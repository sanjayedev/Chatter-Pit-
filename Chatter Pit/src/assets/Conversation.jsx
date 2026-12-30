import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Send } from "lucide-react";
import { MAX_TEXT, MAX_IMAGE } from "../../shared/protocol.js";
import { compressImage } from "./media.js";

const clock = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});

export default function Conversation({
  socket,
  peerId,
  userId,
  thread,
  retry,
  connected,
  view,
  text,
  updateDraft,
  obscured,
}) {
  const file = useRef(null);
  const feed = useRef(null);
  const bottom = useRef(true);
  const lastTyping = useRef(0);
  const [away, setAway] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const ready = connected && Boolean(thread?.messages);
  const last = thread?.messages?.at(-1);
  function follow() {
    if (feed.current && bottom.current)
      feed.current.scrollTop = feed.current.scrollHeight;
  }
  function jump() {
    bottom.current = true;
    setAway(false);
    follow();
  }
  useEffect(follow, [last]);

  // Read only through the last rendered message, never through a newer
  // message that may still be travelling from the server.
  useEffect(() => {
    if (!ready || !last || away || obscured) return;
    function acknowledge() {
      if (!document.hidden && bottom.current && socket.connected)
        socket.emit("chat:read", peerId, last.id);
    }
    acknowledge();
    document.addEventListener("visibilitychange", acknowledge);
    return () => document.removeEventListener("visibilitychange", acknowledge);
  }, [ready, last, away, obscured, socket, peerId]);

  async function send(photo) {
    if (!ready || busy || (!photo && !text.trim())) return;
    setBusy(true);
    setFailure("");
    try {
      const image = photo ? await compressImage(photo) : "";
      if (image.length > MAX_IMAGE) throw Error("Choose a smaller photo.");
      if (!socket.connected)
        throw Error("Connection lost. Try again when online.");
      const payload = photo ? { image } : { text };
      const result = await socket
        .timeout(15000)
        .emitWithAck("chat:message", { peerId, ...payload });
      if (result.error) throw Error(result.error);
      if (!photo) {
        updateDraft(peerId, "", text);
      }
      jump();
    } catch (err) {
      setFailure(
        err.message.includes("timed out")
          ? "Send unconfirmed. Check the chat before resending."
          : err.message
      );
    } finally {
      setBusy(false);
    }
  }

  function edit(event) {
    const value = event.target.value;
    updateDraft(peerId, value);
    if (ready && value && Date.now() - lastTyping.current > 1000) {
      socket.volatile.emit("chat:typing");
      lastTyping.current = Date.now();
    }
  }

  if (thread?.error)
    return (
      <div
        role="alert"
        className="m-auto max-w-sm p-6 text-center text-neutral-300"
      >
        {thread.error}
        <button className="secondary mx-auto mt-5" onClick={retry}>
          Retry
        </button>
      </div>
    );
  return (
    <>
      <div
        role="log"
        aria-label="Messages"
        ref={feed}
        className="min-h-0 flex-1 overflow-y-auto"
        onScroll={(e) => {
          const el = e.currentTarget;
          bottom.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          setAway(!bottom.current);
        }}
      >
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-2 p-4 sm:p-6">
          {!last && (
            <p className="m-auto text-center text-sm text-neutral-400">
              {ready
                ? "No messages yet. Send the first one."
                : connected
                ? "Opening conversation…"
                : "Waiting for a connection…"}
            </p>
          )}
          {thread?.messages?.map((msg, index, all) => {
            const mine = msg.sender === userId;
            const date = new Date(msg.createdAt);
            const showDate =
              !index ||
              date.toDateString() !==
                new Date(all[index - 1].createdAt).toDateString();
            return (
              <div key={msg.id}>
                {showDate && (
                  <p className="py-3 text-center text-xs text-neutral-400">
                    {date.toLocaleDateString(undefined, {
                      dateStyle: "medium",
                    })}
                  </p>
                )}
                <div
                  className={`bubble ${
                    mine ? "ml-auto bg-blue-600" : "bg-neutral-800"
                  }`}
                >
                  {msg.image ? (
                    <button
                      className="block cursor-zoom-in"
                      onClick={() => view(msg.image)}
                    >
                      <img
                        onLoad={follow}
                        src={msg.image}
                        alt="Shared photo"
                        className="max-h-64 rounded-xl"
                      />
                    </button>
                  ) : (
                    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                      {msg.text}
                    </p>
                  )}
                  <time
                    className="mt-1 block text-right text-[11px] text-white/80"
                    dateTime={msg.createdAt}
                  >
                    {clock.format(date)}
                  </time>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {away && (
        <button
          type="button"
          className="secondary mx-auto text-sm"
          onClick={jump}
        >
          Jump to latest
        </button>
      )}
      {failure && (
        <p className="px-5 text-center text-sm text-red-300" role="alert">
          {failure}
        </p>
      )}
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <input
          type="file"
          accept="image/*"
          ref={file}
          className="hidden"
          onChange={(e) => {
            const photo = e.target.files?.[0];
            e.target.value = "";
            if (photo) send(photo);
          }}
        />
        <button
          type="button"
          className="icon"
          aria-label="Send photo"
          disabled={!ready || busy}
          onClick={() => file.current.click()}
        >
          <ImagePlus size={21} />
        </button>
        <textarea
          className="min-w-0 flex-1 resize-none bg-transparent py-2.5 outline-none!"
          rows={1}
          placeholder="Write a message…"
          aria-label="Message"
          value={text}
          maxLength={MAX_TEXT}
          readOnly={busy}
          onChange={edit}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing &&
              !window.matchMedia("(pointer: coarse)").matches
            ) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button
          className="primary size-11 p-0!"
          aria-label="Send message"
          disabled={!text.trim() || busy || !ready}
        >
          {busy ? (
            <Loader2 className="animate-spin" size={18} />
          ) : (
            <Send size={18} />
          )}
        </button>
      </form>
    </>
  );
}
