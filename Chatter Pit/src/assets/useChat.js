import { useCallback, useEffect, useState } from "react";
import { io } from "socket.io-client";
import { validId } from "../../shared/protocol.js";
import { loadIdentity } from "./identity.js";
import { isNative } from "../native.js";

export function useChat(peerId) {
  const [identity] = useState(loadIdentity);
  const { userId, key, server } = identity;
  const [socket] = useState(() =>
    io(server || location.origin, {
      autoConnect: false,
      auth: { userId, key },
      reconnectionDelayMax: 5000,
    })
  );
  const [connected, setConnected] = useState(false);
  const [problem, setProblem] = useState("");
  const [inbox, setInbox] = useState([]);
  const [thread, setThread] = useState(null);
  const [typing, setTyping] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const retry = useCallback(() => {
    if (server && !socket.connected) socket.connect();
    setAttempt((n) => n + 1);
  }, [server, socket]);

  useEffect(() => {
    if (!server) {
      setProblem("Set a realtime server in My ID to start chatting.");
      return;
    }
    let handshakeTimer;
    function checkServer() {
      clearTimeout(handshakeTimer);
      handshakeTimer = setTimeout(() => {
        setProblem(
          "No inbox response. Make sure the server and app are on the same version."
        );
        socket.disconnect();
      }, 10000);
    }
    function online(items) {
      clearTimeout(handshakeTimer);
      setInbox(items);
      setConnected(true);
      setProblem("");
    }
    function offline(error) {
      clearTimeout(handshakeTimer);
      if (error === "io client disconnect") return;
      setConnected(false);
      setProblem(
        error?.message === "Identity rejected"
          ? "This ID is already registered with a different key. Check your server."
          : "Can’t reach the server. Check your connection or server settings."
      );
    }
    function resume() {
      if (!socket.connected && navigator.onLine) socket.connect();
    }
    socket.on("connect", checkServer);
    socket.on("connect_error", offline);
    socket.on("disconnect", offline);
    socket.on("inbox", online);
    socket.connect();
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    const listeners = isNative
      ? [
          import("@capacitor/network").then(({ Network }) =>
            Network.addListener(
              "networkStatusChange",
              ({ connected }) => connected && resume()
            )
          ),
          import("@capacitor/app").then(({ App }) =>
            App.addListener(
              "appStateChange",
              ({ isActive }) => isActive && resume()
            )
          ),
        ]
      : [];
    return () => {
      for (const listener of listeners)
        listener.then((handle) => handle.remove());
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
      socket.off("connect", checkServer);
      socket.off("connect_error", offline);
      socket.off("disconnect", offline);
      socket.off("inbox", online);
      clearTimeout(handshakeTimer);
      socket.disconnect();
    };
  }, [socket, server]);

  useEffect(() => {
    setTyping(false);
    if (!peerId) {
      setThread(null);
      return;
    }
    if (!validId(peerId) || peerId === userId) {
      setThread({
        peerId,
        error: "Use a valid Chatter Pit ID other than your own.",
      });
      return;
    }
    if (!connected) return;
    let disposed = false;
    let joined = false;
    let timer;
    function markRead() {
      if (joined && !document.hidden && socket.connected)
        socket.emit("chat:read", peerId);
    }
    function receive(message) {
      if (
        !joined ||
        (message.sender === userId ? message.peerId : message.sender) !== peerId
      )
        return;
      setThread((current) => ({
        ...current,
        messages: [...current.messages, message].slice(-100),
      }));
      if (message.sender !== userId) {
        setTyping(false);
        markRead();
      }
    }
    function presence(data) {
      if (joined && data.peerId === peerId)
        setThread((current) => ({ ...current, online: data.online }));
    }
    function onTyping(from) {
      if (from !== peerId || !joined) return;
      setTyping(true);
      clearTimeout(timer);
      timer = setTimeout(() => setTyping(false), 2400);
    }
    socket.on("chat:message", receive);
    socket.on("presence", presence);
    socket.on("typing", onTyping);
    document.addEventListener("visibilitychange", markRead);
    setThread(null);
    socket.timeout(12000).emit("chat:join", { peerId }, (err, result) => {
      if (disposed) return;
      if (err || result?.error) {
        setThread({
          peerId,
          error: result?.error || "Couldn’t load this chat. Please retry.",
        });
        return;
      }
      joined = true;
      setThread({ peerId, ...result });
      markRead();
    });
    return () => {
      disposed = true;
      clearTimeout(timer);
      socket.off("chat:message", receive);
      socket.off("presence", presence);
      socket.off("typing", onTyping);
      document.removeEventListener("visibilitychange", markRead);
      if (socket.connected) socket.emit("chat:leave");
    };
  }, [peerId, connected, socket, userId, attempt]);

  return {
    identity,
    socket,
    connected,
    problem,
    inbox,
    typing,
    retry,
    thread: thread?.peerId === peerId ? thread : null,
  };
}
