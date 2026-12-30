import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { io } from "socket.io-client";
import { attachRealtime } from "./realtime.js";
import { openStore } from "./store.js";
import { parseInvite } from "../shared/protocol.js";

const alice = "cp_Alice1",
  bob = "cp_Bobby2",
  chris = "cp_Chris3";
const key = "a".repeat(32);
const next = async (client, event) =>
  (await once(client, event, { signal: AbortSignal.timeout(3000) }))[0];
const joinChat = (client, peerId) =>
  client.timeout(2000).emitWithAck("chat:join", { peerId });
const send = (client, peerId, data) =>
  client.timeout(2000).emitWithAck("chat:message", { peerId, ...data });

async function fixture(t) {
  const server = createServer();
  const realtime = attachRealtime(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port;
  const clients = [];
  t.after(async () => {
    clients.forEach((client) => client.disconnect());
    await realtime.close();
  });
  return async (userId, secret = key) => {
    const client = io(url, {
      forceNew: true,
      reconnection: false,
      auth: { userId, key: secret },
    });
    clients.push(client);
    const event = secret === key ? "inbox" : "connect_error";
    const initial = await next(client, event);
    return { client, initial };
  };
}

test("invites accept existing IDs and Pages paths, reject invalid input", () => {
  assert.equal(parseInvite(" " + alice + " "), alice);
  assert.equal(
    parseInvite("https://example.org/Chatter-Pit-/u/" + bob + "/?test"),
    bob
  );
  for (const bad of [
    "friend",
    "cp_bad",
    "file:///u/" + alice,
    alice + ":extra",
  ])
    assert.equal(parseInvite(bad), "");
});

test("registration binds a key and validated socket identity to messages", async (t) => {
  const connect = await fixture(t);
  const { client: a } = await connect(alice);
  const { initial: error } = await connect(alice, "b".repeat(32));
  assert.equal(error.message, "Identity rejected");
  const { client: b } = await connect(bob);
  assert.ok((await joinChat(a, alice)).error);
  assert.ok((await joinChat(a, chris)).error);
  assert.ok((await send(a, bob, { text: "before join" })).error);
  assert.deepEqual((await joinChat(a, bob)).messages, []);
  for (const data of [
    { text: "   " },
    { text: "x".repeat(4001) },
    { image: "data:image/svg+xml,invalid" },
  ]) {
    assert.ok((await send(a, bob, data)).error);
  }
  const incoming = next(b, "chat:message");
  const ack = await send(a, bob, { userId: chris, text: "  Hello  " });
  const received = await incoming;
  assert.equal(received.sender, alice);
  assert.equal(received.text, "Hello");
  assert.equal(ack.id, received.id);
});

test("a second conversation stays unread until opened, including after reconnect", async (t) => {
  const connect = await fixture(t);
  const { client: a } = await connect(alice);
  const { client: b } = await connect(bob);
  const { client: c } = await connect(chris);
  await joinChat(a, bob);
  await joinChat(c, alice);
  const inbox = next(a, "inbox");
  await send(c, alice, { text: "first" });
  assert.equal((await inbox)[0].unread, 1);
  assert.ok((await send(a, chris, { text: "wrong thread" })).error);
  assert.deepEqual((await joinChat(b, alice)).messages, []);
  a.disconnect();
  await send(c, alice, { text: "second" });
  const { client: back, initial } = await connect(alice);
  assert.equal(initial[0].unread, 2);
  assert.equal(initial[0].preview, "second");
  assert.equal((await joinChat(back, chris)).messages.length, 2);
  const read = next(back, "inbox");
  back.emit("chat:read", chris);
  assert.equal((await read)[0].unread, 0);
});

test("call signaling is limited to paired sockets and clears on disconnect", async (t) => {
  const connect = await fixture(t);
  const { client: a } = await connect(alice);
  const { client: b } = await connect(bob);
  const { client: c } = await connect(chris);
  const offer = {
    to: bob,
    from: chris,
    callType: "audio",
    sdp: { type: "offer", sdp: "test" },
  };
  const ring = next(b, "call:offer");
  a.emit("call:offer", offer);
  assert.equal((await ring).from, alice);
  const busy = next(c, "call:unavailable");
  c.emit("call:offer", offer);
  assert.equal((await busy).busy, true);
  const answer = next(a, "call:answer");
  b.emit("call:answer", { sdp: { type: "answer", sdp: "test" } });
  assert.equal((await answer).from, bob);
  const candidate = next(b, "call:candidate");
  a.emit("call:candidate", { candidate: { candidate: "test" } });
  assert.equal((await candidate).from, alice);
  const ended = next(a, "call:end");
  b.disconnect();
  assert.equal((await ended).from, bob);
  const offline = next(a, "call:unavailable");
  a.emit("call:offer", offer);
  assert.equal((await offline).busy, false);
});

test("file-backed history survives reopening and keeps only the latest 100", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "chatter-pit-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, "test.sqlite");
  const store = openStore(path);
  assert.ok(store.authenticate(alice, key));
  for (let i = 0; i < 101; i++) {
    store.save("pair", {
      id: String(i),
      sender: alice,
      peerId: bob,
      text: String(i),
      image: "",
      createdAt: new Date().toISOString(),
    });
  }
  store.close();
  const reopened = openStore(path);
  assert.equal(reopened.authenticate(alice, "b".repeat(32)), false);
  assert.equal(reopened.history("pair").length, 100);
  assert.equal(reopened.history("pair")[0].text, "1");
  assert.equal(reopened.inbox(bob)[0].preview, "100");
  reopened.close();
});

test("a read acknowledgement cannot clear later messages or another chat", async (t) => {
  const connect = await fixture(t);
  const { client: a } = await connect(alice);
  const { client: b } = await connect(bob);
  const { client: c } = await connect(chris);
  await joinChat(a, bob);
  await joinChat(b, alice);
  await joinChat(c, alice);
  const first = await send(b, alice, { text: "visible" });
  await send(b, alice, { text: "still in transit" });
  const other = await send(c, alice, { text: "another conversation" });
  // An acknowledgement from a different conversation must be ignored.
  a.emit("chat:read", bob, other.id);
  a.emit("chat:read", bob, first.id);
  await joinChat(a, bob);
  const { initial } = await connect(alice);
  assert.equal(initial.find((item) => item.peerId === bob).unread, 1);
  assert.equal(initial.find((item) => item.peerId === chris).unread, 1);
});

test("an invite can recover when its owner registers after a restart", async (t) => {
  const connect = await fixture(t);
  const { client: a } = await connect(alice);
  assert.ok((await joinChat(a, bob)).error);
  const signal = next(a, "presence");
  await connect(bob);
  assert.deepEqual(await signal, { peerId: bob, online: true });
  assert.ok((await send(a, bob, { text: "before rejoin" })).error);
  assert.equal((await joinChat(a, bob)).online, true);
  assert.ok((await send(a, bob, { text: "after rejoin" })).id);
});

test("opening another tab does not make a user available for two calls", async (t) => {
  const connect = await fixture(t);
  const { client: a } = await connect(alice);
  const { client: b } = await connect(bob);
  const { client: c } = await connect(chris);
  const offer = { to: bob, sdp: { type: "offer", sdp: "test" } };
  const incoming = next(b, "call:offer");
  a.emit("call:offer", offer);
  await incoming;
  const { client: tab } = await connect(bob);
  const busy = next(c, "call:unavailable");
  c.emit("call:offer", offer);
  assert.equal((await busy).busy, true);
  const ended = next(a, "call:reject");
  b.emit("call:reject");
  await ended;
  const ring = next(tab, "call:offer");
  c.emit("call:offer", offer);
  assert.equal((await ring).from, chris);
});
