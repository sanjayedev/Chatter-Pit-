import { randomUUID } from "node:crypto";
import { Server } from "socket.io";
import { MAX_IMAGE, MAX_TEXT, validId } from "../shared/protocol.js";
import { openStore } from "./store.js";
import { attachCalls } from "./calls.js";

function room(a, b) {
  return [a, b].sort().join(":");
}

function validMessage(text, image) {
  if (image) {
    return (
      !text &&
      image.length <= MAX_IMAGE &&
      /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(image)
    );
  }
  return text.length > 0 && text.length <= MAX_TEXT;
}

export function attachRealtime(server, databasePath) {
  const store = openStore(databasePath);
  const io = new Server(server, {
    cors: { origin: process.env.CHATTER_PIT_CLIENT_ORIGIN || "*" },
    maxHttpBufferSize: MAX_IMAGE + 64000,
  });
  server.once("close", () => store.close());
  const activeCalls = new Set();
  const online = (id) => io.sockets.adapter.rooms.has("user:" + id);
  function refresh(id) {
    if (online(id)) io.to("user:" + id).emit("inbox", store.inbox(id));
  }

  io.use((socket, next) => {
    const { userId, key } = socket.handshake.auth || {};
    if (!store.authenticate(userId, key)) {
      return next(new Error("Identity rejected"));
    }
    socket.data.userId = userId;
    next();
  });

  io.on("connection", (socket) => {
    const { userId } = socket.data;
    const own = "user:" + userId;
    socket.join(own);
    socket.emit("inbox", store.inbox(userId));
    const presence = () =>
      io
        .to("watch:" + userId)
        .emit("presence", { peerId: userId, online: online(userId) });
    presence();
    socket.on("disconnect", presence);
    attachCalls(
      socket,
      (id) => {
        if (!validId(id)) return;
        const ids = io.sockets.adapter.rooms.get("user:" + id);
        return ids && io.sockets.sockets.get(Array.from(ids).at(-1));
      },
      activeCalls
    );

    function leave() {
      const peer = socket.data.watching;
      if (!peer) return;
      socket.leave("watch:" + peer);
      socket.data.watching = null;
      socket.data.peer = null;
    }
    socket.on("chat:leave", leave);
    socket.on("chat:join", (data, reply) => {
      if (typeof reply !== "function") return;
      leave();
      const peer = data?.peerId;
      if (!validId(peer) || peer === userId)
        return reply({ error: "Enter another person's Chatter Pit ID." });
      // After an in-memory restart the other browser may reconnect later.
      // Watch for registration, but grant no messaging access until rejoin.
      socket.data.watching = peer;
      socket.join("watch:" + peer);
      if (!store.exists(peer))
        return reply({
          error:
            "ID not found. Check the ID and ask your friend to open Chatter Pit on the same server.",
        });
      socket.data.peer = peer;
      reply({
        messages: store.history(room(userId, peer)),
        online: online(peer),
      });
    });

    socket.on("chat:typing", () => {
      if (socket.data.peer)
        socket.to("user:" + socket.data.peer).volatile.emit("typing", userId);
    });
    socket.on("chat:read", (peer, through) => {
      // Older clients send only the peer ID.
      if (through !== undefined && typeof through !== "string") return;
      if (
        peer === socket.data.peer &&
        peer &&
        store.markRead(userId, peer, room(userId, peer), through)
      )
        refresh(userId);
    });
    socket.on("chat:message", (data, reply) => {
      if (typeof reply !== "function") return;
      const peerId = socket.data.peer;
      const text = typeof data?.text === "string" ? data.text.trim() : "";
      const image = typeof data?.image === "string" ? data.image : "";
      if (!peerId || peerId !== data?.peerId || !validMessage(text, image)) {
        return reply({
          error: "Message rejected. Check the chat, text length or photo size.",
        });
      }
      const message = {
        id: randomUUID(),
        sender: userId,
        peerId,
        text,
        image,
        createdAt: new Date().toISOString(),
      };
      store.save(room(userId, peerId), message);
      io.to(own)
        .to("user:" + peerId)
        .emit("chat:message", message);
      refresh(userId);
      refresh(peerId);
      reply({ id: message.id });
    });
  });
  return io;
}
