import { useDrafts } from "./useDrafts.js";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  MessageCircle,
  Phone,
  QrCode,
  Search,
  SquarePen,
  Video,
  WifiOff,
  X,
} from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { isNative } from "../native.js";
import { parseInvite, validId } from "../../shared/protocol.js";
import { useChat } from "./useChat.js";
import useCalls from "./useCalls.jsx";
import Conversation from "./Conversation.jsx";
import Account from "./id.jsx";

function NewChat({ open, close, userId, start }) {
  const [error, setError] = useState("");
  function submit(event) {
    event.preventDefault();
    const id = parseInvite(new FormData(event.currentTarget).get("id"));
    if (!id || id === userId) {
      setError(
        id
          ? "That's your own ID. Enter a friend's ID."
          : "Enter a valid cp_ ID or invitation link."
      );
      return;
    }
    close();
    start(id);
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!value) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-30 bg-black/75" />
        <Dialog.Content className="card fixed top-1/2 left-1/2 z-40 w-[92%] max-w-sm -translate-x-1/2 -translate-y-1/2">
          <Dialog.Title className="text-lg font-semibold">
            New chat
          </Dialog.Title>
          <Dialog.Description className="mt-2 mb-5 text-sm text-neutral-400">
            Paste a friend's ID or their Chatter Pit link.
          </Dialog.Description>
          <form onSubmit={submit}>
            <input
              className="field"
              name="id"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="cp_… or https://…"
              aria-label="ID or invitation link"
              onChange={() => setError("")}
            />
            {error && (
              <p role="alert" className="mt-2 text-sm text-red-300">
                {error}
              </p>
            )}
            <button className="primary mt-5 w-full">Open chat</button>
          </form>
          <Dialog.Close
            className="icon absolute top-3 right-3"
            aria-label="Close"
          >
            <X size={19} />
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Inbox({
  inbox,
  peerId,
  openChat,
  account,
  userId,
  create,
  connected,
}) {
  const [query, setQuery] = useState("");
  const matches = inbox.filter((item) =>
    item.peerId.toLowerCase().includes(query.trim().toLowerCase())
  );
  return (
    <aside className={`inbox ${peerId ? "hidden md:flex" : "flex"}`}>
      <div className="flex items-center justify-between gap-2 px-5 pt-6">
        <h1 className="text-2xl font-semibold tracking-tight">Chats</h1>
        <button
          onClick={create}
          className="primary text-sm"
          aria-label="Start new chat"
        >
          <SquarePen size={17} />
          New chat
        </button>
      </div>
      {inbox.length > 0 && (
        <label className="mx-4 mt-5 flex items-center gap-2 rounded-xl bg-neutral-800 px-3 focus-within:ring-1 focus-within:ring-blue-400">
          <Search size={17} className="text-neutral-400" />
          <input
            type="search"
            aria-label="Search chats"
            className="w-full py-3 text-sm outline-none!"
            placeholder="Search by ID"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {!inbox.length && (
          <div className="mx-auto mt-12 max-w-64 text-center">
            <MessageCircle className="mx-auto mb-4 text-blue-400" size={32} />
            <p className="font-medium">Start your first chat</p>
            <p className="mt-2 text-sm leading-6 text-neutral-400">
              Enter a friend's ID in New chat or share yours with them.
            </p>
            <button
              onClick={account}
              className="secondary mx-auto mt-5 text-sm"
            >
              <QrCode size={18} />
              Share my ID
            </button>
          </div>
        )}
        {inbox.length > 0 && !matches.length && (
          <p className="p-5 text-center text-neutral-400">No matching chats</p>
        )}
        {matches.map((item) => {
          const date = new Date(item.createdAt);
          return (
            <button
              key={item.peerId}
              onClick={() => openChat(item.peerId)}
              aria-current={peerId === item.peerId ? "page" : undefined}
              className="mt-1 flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-neutral-800 aria-current:bg-blue-500/15"
            >
              <span className="avatar">{item.peerId.slice(3, 5)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">
                  {item.peerId}
                </span>
                <span className="mt-1 block truncate text-sm text-neutral-400">
                  {item.draft ? (
                    <span className="text-amber-300">Draft: {item.draft}</span>
                  ) : (
                    <>
                      {item.sender === userId ? "You: " : ""}
                      {item.preview}
                    </>
                  )}
                </span>
              </span>
              <span className="flex flex-col items-end gap-1 text-xs text-neutral-400">
                {!item.createdAt
                  ? null
                  : date.toDateString() === new Date().toDateString()
                  ? date.toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : date.toLocaleDateString()}
                {item.unread > 0 && (
                  <span
                    className="rounded-full bg-blue-600 px-2 py-0.5 text-white"
                    aria-label={item.unread + " unread"}
                  >
                    {item.unread}
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <button
        className="flex items-center gap-3 border-t border-neutral-800 p-5 text-left hover:bg-neutral-800"
        onClick={account}
      >
        <QrCode size={22} />
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-neutral-400">My ID</span>
          {userId}
        </span>
        <span
          className={
            connected ? "text-xs text-emerald-400" : "text-xs text-amber-300"
          }
        >
          {connected ? "Online" : "Offline"}
        </span>
      </button>
    </aside>
  );
}

export default function ChatPage({ account = false }) {
  const { peerId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { identity, socket, connected, problem, inbox, thread, typing, retry } =
    useChat(peerId);
  const { userId } = identity;
  const [newChat, setNewChat] = useState(false);
  const [image, setImage] = useState("");
  const [notice, setNotice] = useState("");
  const timer = useRef(null);
  const { drafts, updateDraft } = useDrafts(identity);
  const rows = inbox.map((item) => ({
    ...item,
    draft: drafts.get(item.peerId),
  }));
  const known = new Set(inbox.map((item) => item.peerId));
  for (const [id, draft] of drafts) {
    if (!known.has(id)) rows.unshift({ peerId: id, draft, unread: 0 });
  }
  const notify = useCallback((message) => {
    clearTimeout(timer.current);
    setNotice(message);
    timer.current = setTimeout(() => setNotice(""), 4000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  const { overlay, startCall, hangUp, rejectCall, callStatus } = useCalls(
    socket,
    userId,
    peerId,
    notify
  );
  const unread = inbox.reduce(
    (count, item) => count + (item.peerId === peerId ? 0 : item.unread),
    0
  );
  const canCall = connected && thread?.online && callStatus === "idle";
  const openChat = (id) => navigate("/u/" + id);
  const showAccount = () => navigate("/Account", { state: { peerId } });
  const pending =
    location.state?.peerId || new URLSearchParams(location.search).get("peer");
  const back = () =>
    navigate(account && validId(pending) ? "/u/" + pending : "/ChatPage", {
      replace: true,
    });

  useEffect(() => {
    if (callStatus !== "idle") {
      setNewChat(false);
      setImage("");
    }
  }, [callStatus]);

  useEffect(() => {
    if (!isNative) return;
    const listener = import("@capacitor/app").then(({ App }) =>
      App.addListener("backButton", () => {
        if (callStatus === "ringing") rejectCall();
        else if (callStatus !== "idle") hangUp();
        else if (image) setImage("");
        else if (newChat) setNewChat(false);
        else if (peerId || account) back();
        else App.exitApp();
      })
    );
    return () => {
      listener.then((handle) => handle.remove());
    };
  });

  return (
    <>
      {notice && (
        <div
          role="status"
          className="fixed top-6 left-1/2 z-[100] w-max max-w-[90%] -translate-x-1/2 rounded-2xl border border-neutral-700 bg-neutral-800 px-5 py-3 text-sm shadow-xl"
        >
          {notice}
        </div>
      )}
      {overlay}
      {account ? (
        <Account
          identity={identity}
          connected={connected}
          problem={problem}
          back={back}
          notify={notify}
        />
      ) : (
        <div className="flex h-dvh flex-col">
          {problem && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-center gap-3 bg-amber-950 px-4 py-2 text-sm text-amber-100"
            >
              <WifiOff size={17} />
              <span>{problem}</span>
              {identity.server && (
                <button className="underline" onClick={retry}>
                  Retry
                </button>
              )}
              <button className="underline" onClick={showAccount}>
                Server settings
              </button>
            </div>
          )}
          <div className="mx-auto flex min-h-0 w-full max-w-[1440px] flex-1">
            <Inbox
              inbox={rows}
              peerId={peerId}
              userId={userId}
              openChat={openChat}
              create={() => setNewChat(true)}
              account={showAccount}
              connected={connected}
            />
            {!peerId ? (
              <main className="hidden flex-1 flex-col items-center justify-center px-8 text-center md:flex">
                <img
                  width="76"
                  className="mb-4 rounded-2xl"
                  src={import.meta.env.BASE_URL + "app-icon.svg"}
                  alt=""
                />
                <h2 className="text-2xl font-semibold tracking-tight">
                  Chatter Pit
                </h2>
                <p className="mt-2 text-neutral-400">
                  Choose a chat or start a new conversation.
                </p>
              </main>
            ) : (
              <main className="flex min-w-0 flex-1 flex-col">
                <header className="flex items-center gap-1 border-b border-neutral-800 px-2 py-3 sm:gap-3 sm:px-5">
                  <button
                    className="icon relative"
                    onClick={back}
                    aria-label="Back to chats"
                  >
                    <ArrowLeft size={20} />
                    {unread > 0 && (
                      <span className="absolute top-0 right-0 rounded-full bg-blue-600 px-1.5 text-xs md:hidden">
                        {unread}
                      </span>
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-semibold">
                      {validId(peerId) ? peerId : "Invalid invite"}
                    </h2>
                    <p className="text-xs text-neutral-400">
                      {!connected
                        ? "Disconnected"
                        : thread?.error
                        ? "Unavailable"
                        : typing
                        ? "Typing…"
                        : thread?.online
                        ? "Online"
                        : thread
                        ? "Offline"
                        : "Connecting…"}
                    </p>
                  </div>
                  <button
                    className="icon"
                    onClick={() => startCall("audio")}
                    disabled={!canCall}
                    aria-label="Start voice call"
                  >
                    <Phone size={19} />
                  </button>
                  <button
                    className="icon"
                    onClick={() => startCall("video")}
                    disabled={!canCall}
                    aria-label="Start video call"
                  >
                    <Video size={21} />
                  </button>
                </header>
                <Conversation
                  key={peerId}
                  {...{
                    socket,
                    thread,
                    peerId,
                    userId,
                    connected,
                    retry,
                    updateDraft,
                    text: drafts.get(peerId) || "",
                    obscured: Boolean(
                      image || newChat || callStatus !== "idle"
                    ),
                  }}
                  view={setImage}
                />
              </main>
            )}
          </div>
          {newChat && (
            <NewChat
              open
              close={() => setNewChat(false)}
              start={openChat}
              userId={userId}
            />
          )}
          <Dialog.Root open={Boolean(image)} onOpenChange={() => setImage("")}>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-40 bg-black/90" />
              <Dialog.Content
                className="fixed inset-0 z-50 grid place-items-center"
                aria-describedby={undefined}
                onClick={() => setImage("")}
              >
                <Dialog.Title className="sr-only">Photo viewer</Dialog.Title>
                <Dialog.Close
                  className="icon absolute top-4 right-4 bg-neutral-800"
                  aria-label="Close photo"
                >
                  <X />
                </Dialog.Close>
                <img
                  alt="Full-size shared photo"
                  src={image}
                  className="max-h-[90dvh] max-w-[95vw]"
                  onClick={(e) => e.stopPropagation()}
                />
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      )}
    </>
  );
}
