import { useCallback, useEffect, useRef, useState } from "react";
import {
  Loader2,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
} from "lucide-react";
import { getIceServers } from "./media.js";

const RING_TIMEOUT_MS = 35000;

function callError(error, type) {
  if (!navigator.mediaDevices?.getUserMedia)
    return "Calls require HTTPS and a browser with microphone support.";
  const devices = type === "video" ? "camera and microphone" : "microphone";
  switch (error.name) {
    case "NotAllowedError":
      return "Allow access to your " + devices + " in settings and try again.";
    case "NotFoundError":
      return "Couldn’t find the required " + devices + ".";
    case "NotReadableError":
      return (
        "Another app may be using your " + devices + ". Close it and try again."
      );
    default:
      return "Couldn’t start the call. Check your connection and try again.";
  }
}

function formatDuration(totalSeconds) {
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

export default function useCalls(socket, userId, peerId, flashNotice) {
  const generation = useRef(0);
  // ---- Call state ----------------------------------------------------------
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const callPeerRef = useRef("");
  const callStatusRef = useRef("idle");
  const incomingCallRef = useRef(null);
  const ringTimerRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);

  // idle | calling | ringing | connecting | connected
  const [callStatus, setCallStatus] = useState("idle");
  const [callType, setCallType] = useState("audio");
  const [callPeer, setCallPeer] = useState("");
  const [incomingCall, setIncomingCall] = useState(null);
  const [mediaReady, setMediaReady] = useState(false);
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [callSeconds, setCallSeconds] = useState(0);

  useEffect(() => {
    callStatusRef.current = callStatus;
  }, [callStatus]);

  useEffect(() => {
    incomingCallRef.current = incomingCall;
  }, [incomingCall]);

  // Keep the <video> elements bound to their streams across re-renders.
  useEffect(() => {
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
  }, [callStatus, callType]);

  // Call duration ticker.
  useEffect(() => {
    if (callStatus !== "connected") {
      setCallSeconds(0);
      return undefined;
    }
    const interval = setInterval(() => setCallSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [callStatus]);

  const clearRingTimer = () => {
    clearTimeout(ringTimerRef.current);
    ringTimerRef.current = null;
  };

  // ---- WebRTC helpers ------------------------------------------------------
  const resetCall = useCallback(
    (notifyPeer) => {
      clearRingTimer();
      generation.current++;
      incomingCallRef.current = null;
      callStatusRef.current = "idle";
      if (notifyPeer && socket.connected && callPeerRef.current) {
        socket.emit("call:end", {
          to: callPeerRef.current,
          from: userId,
        });
      }

      if (pcRef.current) {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
        pcRef.current = null;
      }

      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      remoteStreamRef.current = null;
      pendingCandidatesRef.current = [];
      callPeerRef.current = "";

      setCallStatus("idle");
      setCallPeer("");
      setIncomingCall(null);
      setMediaReady(false);
      setMicOn(true);
      setCamOn(true);
    },
    [socket, userId]
  );

  const flushCandidates = async () => {
    const pc = pcRef.current;
    if (!pc) return;

    const queued = pendingCandidatesRef.current;
    pendingCandidatesRef.current = [];
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // A failed candidate is non-fatal; ICE keeps trying others.
      }
    }
  };

  const createPeerConnection = (remotePeerId, selfId) => {
    const pc = new RTCPeerConnection({ iceServers: getIceServers() });

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit("call:candidate", {
          to: remotePeerId,
          from: selfId,
          candidate: event.candidate,
        });
      }
    };

    pc.ontrack = (event) => {
      const [stream] = event.streams;
      remoteStreamRef.current = stream;
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = stream;
      }
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === "connected") {
        clearRingTimer();
        setCallStatus("connected");
      } else if (["failed", "disconnected", "closed"].includes(state)) {
        if (pcRef.current === pc) {
          if (state === "failed") {
            flashNotice("Call connection lost.");
          }
          resetCall(true);
        }
      }
    };

    pcRef.current = pc;
    return pc;
  };

  const getLocalMedia = async (type, version) => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: type === "video",
    });
    if (version !== generation.current) {
      stream.getTracks().forEach((track) => track.stop());
      return null;
    }
    localStreamRef.current = stream;
    setMediaReady(true);
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = stream;
    }
    return stream;
  };

  const startCall = async (type) => {
    const peer = peerId;
    if (!peer || callStatusRef.current !== "idle" || callPeerRef.current)
      return;
    if (!socket.connected) {
      flashNotice("You're offline. Reconnect to start a call.");
      return;
    }

    setCallType(type);
    setCallPeer(peer);
    callPeerRef.current = peer;
    setCallStatus("calling");

    const version = ++generation.current;
    try {
      const stream = await getLocalMedia(type, version);
      if (!stream) return;
      const pc = createPeerConnection(peer, userId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      if (version !== generation.current) return;
      socket.emit("call:offer", {
        to: peer,
        from: userId,
        callType: type,
        sdp: offer,
      });

      // Give up if the other side never picks up.
      clearRingTimer();
      ringTimerRef.current = setTimeout(() => {
        if (callStatusRef.current === "calling") {
          flashNotice("No answer.");
          resetCall(true);
        }
      }, RING_TIMEOUT_MS);
    } catch (error) {
      if (version !== generation.current) return;
      flashNotice(callError(error, type));
      resetCall(false);
    }
  };

  const acceptCall = async () => {
    const invite = incomingCallRef.current;
    if (!invite) return;

    const { from, callType: type, sdp } = invite;
    clearRingTimer();

    setCallType(type);
    setCallPeer(from);
    callPeerRef.current = from;
    setCallStatus("connecting");
    setIncomingCall(null);

    const version = ++generation.current;
    try {
      const stream = await getLocalMedia(type, version);
      if (!stream) return;
      const pc = createPeerConnection(from, userId);
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await flushCandidates();

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      if (version !== generation.current) return;
      socket.emit("call:answer", {
        to: from,
        from: userId,
        sdp: answer,
      });
    } catch (error) {
      if (version !== generation.current) return;
      flashNotice(callError(error, type));
      socket.emit("call:reject", { to: from, from: userId });
      resetCall(false);
    }
  };

  const rejectCall = () => {
    clearRingTimer();
    const invite = incomingCallRef.current;
    if (invite) {
      socket.emit("call:reject", { to: invite.from, from: userId });
    }
    resetCall(false);
  };

  const hangUp = useCallback(() => resetCall(true), [resetCall]);

  const toggleMic = () => {
    const tracks = localStreamRef.current?.getAudioTracks() || [];
    tracks.forEach((track) => {
      track.enabled = !track.enabled;
    });
    setMicOn((value) => !value);
  };

  const toggleCam = () => {
    const tracks = localStreamRef.current?.getVideoTracks() || [];
    tracks.forEach((track) => {
      track.enabled = !track.enabled;
    });
    setCamOn((value) => !value);
  };

  useEffect(() => {
    const disconnected = () => resetCall(false);
    socket.on("disconnect", disconnected);
    // ---- Call signaling ----------------------------------------------------
    socket.on("call:offer", ({ from, callType: type, sdp }) => {
      if (pcRef.current || callPeerRef.current) {
        socket.emit("call:reject", { to: from, from: userId });
        return;
      }
      callPeerRef.current = from;
      setIncomingCall({ from, callType: type, sdp });
      setCallStatus("ringing");

      clearRingTimer();
      ringTimerRef.current = setTimeout(() => {
        if (callStatusRef.current === "ringing") {
          socket.emit("call:reject", { to: from, from: userId });
          flashNotice(`Missed call from ${from}.`);
          resetCall(false);
        }
      }, RING_TIMEOUT_MS);
    });

    socket.on("call:answer", async ({ sdp }) => {
      const pc = pcRef.current;
      if (!pc) return;
      try {
        clearRingTimer();
        setCallStatus("connecting");
        await pc.setRemoteDescription(new RTCSessionDescription(sdp));
        await flushCandidates();
      } catch {
        if (pcRef.current !== pc) return;
        flashNotice("Could not establish the call connection.");
        resetCall(true);
      }
    });

    socket.on("call:candidate", async ({ candidate }) => {
      const pc = pcRef.current;
      if (pc && pc.remoteDescription && pc.remoteDescription.type) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // ICE negotiation continues with other candidates.
        }
      } else {
        pendingCandidatesRef.current.push(candidate);
      }
    });

    socket.on("call:reject", () => {
      flashNotice("Call was declined.");
      resetCall(false);
    });

    socket.on("call:end", () => {
      // If we were still being rung, the caller hung up first: missed call.
      if (callStatusRef.current === "ringing") {
        const from = incomingCallRef.current?.from;
        flashNotice(from ? `Missed call from ${from}.` : "Missed call.");
      }
      resetCall(false);
    });

    socket.on("call:unavailable", ({ busy }) => {
      flashNotice(
        busy ? "Already on another call." : "That user is offline right now."
      );
      resetCall(false);
    });

    return () => {
      socket.off("disconnect", disconnected);
      for (const event of [
        "offer",
        "answer",
        "candidate",
        "reject",
        "end",
        "unavailable",
      ]) {
        socket.off("call:" + event);
      }
      resetCall(true);
    };
  }, [socket, userId, flashNotice, resetCall]);

  useEffect(() => {
    if (callStatus !== "connecting") return;
    const timer = setTimeout(() => {
      flashNotice("Call timed out. Check your network and try again.");
      resetCall(true);
    }, RING_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [callStatus, flashNotice, resetCall]);

  const showCallOverlay =
    callStatus === "calling" ||
    callStatus === "connecting" ||
    callStatus === "connected";

  const callStatusText = {
    calling: "Calling…",
    connecting: "Connecting…",
    connected: formatDuration(callSeconds),
  }[callStatus];

  const overlay = (
    <>
      {/* Incoming call screen */}
      {callStatus === "ringing" && incomingCall && (
        <div className="fixed inset-0 z-[80] flex flex-col items-center justify-between bg-neutral-950 py-16">
          <div className="flex flex-col items-center">
            <p className="text-sm uppercase tracking-widest text-neutral-400">
              Incoming {incomingCall.callType} call
            </p>
            <div className="mt-8 flex h-28 w-28 items-center justify-center rounded-full bg-neutral-800">
              {incomingCall.callType === "video" ? (
                <Video size={48} />
              ) : (
                <Phone size={48} />
              )}
            </div>
            <p className="mt-6 text-2xl font-semibold">{incomingCall.from}</p>
            <p className="mt-1 text-sm text-neutral-500">Chatter Pit</p>
          </div>

          <div className="flex w-full items-center justify-around px-10">
            <button
              onClick={rejectCall}
              className="flex flex-col items-center gap-2"
              aria-label="Decline call"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 hover:bg-red-500">
                <PhoneOff size={26} />
              </span>
              <span className="text-xs text-neutral-400">Decline</span>
            </button>
            <button
              onClick={acceptCall}
              className="flex flex-col items-center gap-2"
              aria-label="Accept call"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-green-600 hover:bg-green-500">
                <Phone size={26} />
              </span>
              <span className="text-xs text-neutral-400">Accept</span>
            </button>
          </div>
        </div>
      )}

      {/* Active call overlay */}
      {showCallOverlay && (
        <div className="fixed inset-0 z-[80] flex flex-col bg-neutral-950">
          <div className="relative flex-1 overflow-hidden bg-black">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className={`h-full w-full object-cover ${
                callType === "video" && callStatus === "connected"
                  ? ""
                  : "hidden"
              }`}
            />

            {(callType !== "video" || callStatus !== "connected") && (
              <div className="flex h-full flex-col items-center justify-center text-neutral-300">
                <div className="mb-4 flex h-24 w-24 items-center justify-center rounded-full bg-neutral-800">
                  {callType === "video" ? (
                    <Video size={40} />
                  ) : (
                    <Phone size={40} />
                  )}
                </div>
                <p className="text-lg font-semibold">{callPeer}</p>
                {callStatus !== "connected" && (
                  <p className="mt-2 flex items-center gap-2 text-sm text-neutral-400">
                    <Loader2 size={14} className="animate-spin" />
                    {callStatusText}
                  </p>
                )}
              </div>
            )}

            <p className="absolute left-1/2 top-6 -translate-x-1/2 rounded-full bg-black/50 px-4 py-1 text-sm text-neutral-200">
              {callStatus === "connected"
                ? `${
                    callType === "video" ? "Video" : "Voice"
                  } · ${callStatusText}`
                : callStatusText}
            </p>

            {callType === "video" && (
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="absolute bottom-28 right-4 h-40 w-28 rounded-xl border border-neutral-700 object-cover"
              />
            )}
          </div>

          <div className="flex items-center justify-center gap-6 bg-neutral-900 py-6">
            <button
              disabled={!mediaReady}
              onClick={toggleMic}
              className={`flex h-14 w-14 items-center justify-center rounded-full ${
                micOn ? "bg-neutral-700 hover:bg-neutral-600" : "bg-red-600"
              }`}
              aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
              title={micOn ? "Mute" : "Unmute"}
            >
              {micOn ? <Mic size={22} /> : <MicOff size={22} />}
            </button>

            {callType === "video" && (
              <button
                disabled={!mediaReady}
                onClick={toggleCam}
                className={`flex h-14 w-14 items-center justify-center rounded-full ${
                  camOn ? "bg-neutral-700 hover:bg-neutral-600" : "bg-red-600"
                }`}
                aria-label={camOn ? "Turn camera off" : "Turn camera on"}
                title={camOn ? "Camera off" : "Camera on"}
              >
                {camOn ? <Video size={22} /> : <VideoOff size={22} />}
              </button>
            )}

            <button
              onClick={hangUp}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 hover:bg-red-500"
              aria-label="End call"
              title="End call"
            >
              <PhoneOff size={26} />
            </button>
          </div>
        </div>
      )}
    </>
  );
  return { overlay, startCall, hangUp, rejectCall, callStatus };
}
