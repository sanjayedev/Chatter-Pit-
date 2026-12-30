// Each socket can participate in one call. Route subsequent signaling only
// between the two selected sockets, including when a user has multiple tabs.
export function attachCalls(socket, findPeer, activeCalls) {
  const from = socket.data.userId;
  function finish(event) {
    const other = socket.data.call;
    if (!other) return;
    activeCalls.delete(from);
    activeCalls.delete(other.data.userId);
    socket.data.call = null;
    other.data.call = null;
    other.emit(event, { from });
  }

  socket.on("call:offer", (offer) => {
    if (socket.data.call) return;
    if (activeCalls.has(from) || activeCalls.has(offer?.to)) {
      socket.emit("call:unavailable", { busy: true });
      return;
    }
    const other = findPeer(offer?.to);
    if (
      !other ||
      other === socket ||
      offer.to === from ||
      other.data.call ||
      offer.sdp?.type !== "offer" ||
      typeof offer.sdp.sdp !== "string" ||
      offer.sdp.sdp.length > 100000
    ) {
      socket.emit("call:unavailable", { busy: Boolean(other?.data.call) });
      return;
    }
    activeCalls.add(from);
    activeCalls.add(offer.to);
    socket.data.call = other;
    other.data.call = socket;
    other.emit("call:offer", {
      from,
      callType: offer.callType === "video" ? "video" : "audio",
      sdp: { type: "offer", sdp: offer.sdp.sdp },
    });
  });
  socket.on("call:answer", (data) => {
    if (
      data?.sdp?.type === "answer" &&
      typeof data.sdp.sdp === "string" &&
      data.sdp.sdp.length <= 100000
    ) {
      socket.data.call?.emit("call:answer", {
        from,
        sdp: { type: "answer", sdp: data.sdp.sdp },
      });
    }
  });
  socket.on("call:candidate", (data) => {
    if (
      typeof data?.candidate?.candidate === "string" &&
      data.candidate.candidate.length <= 4096
    ) {
      socket.data.call?.emit("call:candidate", {
        from,
        candidate: data.candidate,
      });
    }
  });
  socket.on("call:reject", () => finish("call:reject"));
  socket.on("call:end", () => finish("call:end"));
  socket.on("disconnect", () => finish("call:end"));
}
