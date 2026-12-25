import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Columns2,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  PhoneOff,
  PictureInPicture2,
  SwitchCamera,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { encodeRetroCanvasSnapshot } from '../media';
import type { MediaPayload, RetroCamPreset, RtcSignal, WebcamSession } from '../types';

interface RetroCamConfig {
  label: string;
  width: number;
  height: number;
  fps: number;
  maxBitrate: number;
  scanlines: boolean;
  pixelated: boolean;
}

const RETRO_CAM_PRESETS: Record<RetroCamPreset, RetroCamConfig> = {
  classic_2002: {
    label: "Classic '02",
    width: 160,
    height: 120,
    fps: 8,
    maxBitrate: 80_000,
    scanlines: true,
    pixelated: true,
  },
  super_2005: {
    label: "Retro '05",
    width: 240,
    height: 180,
    fps: 12,
    maxBitrate: 140_000,
    scanlines: true,
    pixelated: false,
  },
  clear_retro: {
    label: 'Clear',
    width: 320,
    height: 240,
    fps: 15,
    maxBitrate: 230_000,
    scanlines: false,
    pixelated: false,
  },
};

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

interface RetroWebcamModalProps {
  conversationId: string;
  myUid: string;
  myDisplayName: string;
  partnerUid: string | null;
  partnerName: string;
  partnerSession: WebcamSession | null;
  canSendSnapshot: boolean;
  minimized: boolean;
  autoStartCamera?: boolean;
  onToggleMinimize: () => void;
  onSwitchToCallChat: () => void;
  onNotifyPartnerCall: () => void;
  onSendSnapshot: (media: MediaPayload) => Promise<void>;
  onClose: () => void;
}

export function RetroWebcamModal({
  conversationId,
  myUid,
  myDisplayName,
  partnerUid,
  partnerName,
  partnerSession,
  canSendSnapshot,
  minimized,
  autoStartCamera = false,
  onToggleMinimize,
  onSwitchToCallChat,
  onNotifyPartnerCall,
  onSendSnapshot,
  onClose,
}: RetroWebcamModalProps) {
  const [preset, setPreset] = useState<RetroCamPreset>('super_2005');
  const [broadcasting, setBroadcasting] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(true);
  const [speakerEnabled, setSpeakerEnabled] = useState(true);
  const [needsAudioTap, setNeedsAudioTap] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [layoutMode, setLayoutMode] = useState<'split' | 'pip'>('split');
  const [statusLabel, setStatusLabel] = useState<string>('Ready');
  const [errorMsg, setErrorMsg] = useState('');
  const [snapping, setSnapping] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);
  const [hasRemoteAudio, setHasRemoteAudio] = useState(false);

  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null);
  const localCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  const rawMediaStreamRef = useRef<MediaStream | null>(null);
  const retroStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream>(new MediaStream());
  const drawTimerRef = useRef<number | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const processedSignalsRef = useRef<Set<string>>(new Set());
  const autoConnectedRef = useRef(false);
  const autoStartedRef = useRef(false);
  const notifiedPartnerRef = useRef(false);
  const presetRef = useRef<RetroCamPreset>(preset);
  presetRef.current = preset;
  const speakerEnabledRef = useRef<boolean>(speakerEnabled);
  speakerEnabledRef.current = speakerEnabled;

  const isPolitePeer = Boolean(partnerUid && myUid < partnerUid);

  const sendSignal = useCallback(
    async (kind: RtcSignal['kind'], payloadObj: unknown) => {
      if (!partnerUid) return;
      try {
        await addDoc(collection(db, 'conversations', conversationId, 'rtcSignals'), {
          fromUid: myUid,
          toUid: partnerUid,
          kind,
          payload: JSON.stringify(payloadObj),
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal signaling error
      }
    },
    [conversationId, myUid, partnerUid]
  );

  const applyRetroBitrateCap = useCallback(async (pc: RTCPeerConnection, maxBitrate: number) => {
    for (const sender of pc.getSenders()) {
      if (sender.track && sender.track.kind === 'video') {
        try {
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}];
          }
          params.encodings[0].maxBitrate = maxBitrate;
          params.encodings[0].maxFramerate = RETRO_CAM_PRESETS[presetRef.current].fps;
          await sender.setParameters(params);
        } catch {
          // Some browsers ignore setParameters constraints
        }
      }
    }
  }, []);

  const ensureRemoteAudioPlayback = useCallback(() => {
    const el = remoteVideoRef.current;
    if (!el) return;
    el.muted = !speakerEnabledRef.current;
    el.volume = 1;
    el.play()
      .then(() => setNeedsAudioTap(false))
      .catch(() => {
        if (speakerEnabledRef.current) {
          setNeedsAudioTap(true);
        }
      });
  }, []);

  const closePeerConnection = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    pendingIceRef.current = [];
    remoteStreamRef.current = new MediaStream();
    setHasRemoteVideo(false);
    setHasRemoteAudio(false);
    setNeedsAudioTap(false);
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
  }, []);

  const createPeerConnection = useCallback((): RTCPeerConnection => {
    closePeerConnection();
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pcRef.current = pc;

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        void sendSignal('ice', ev.candidate.toJSON());
      }
    };

    pc.ontrack = (ev) => {
      const incoming = remoteStreamRef.current;
      if (ev.track && !incoming.getTracks().some((t) => t.id === ev.track.id)) {
        incoming.addTrack(ev.track);
      }
      if (ev.streams[0]) {
        for (const t of ev.streams[0].getTracks()) {
          if (!incoming.getTracks().some((ex) => ex.id === t.id)) {
            incoming.addTrack(t);
          }
        }
      }
      if (ev.track?.kind === 'video') {
        setHasRemoteVideo(true);
      }
      if (ev.track?.kind === 'audio') {
        setHasRemoteAudio(true);
      }
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = incoming;
        ensureRemoteAudioPlayback();
      }
      setStatusLabel(`Live with ${partnerName}`);
    };

    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') {
        setStatusLabel(`Live with ${partnerName}`);
        ensureRemoteAudioPlayback();
      } else if (st === 'connecting') {
        setStatusLabel(`Connecting to ${partnerName}...`);
      } else if (st === 'disconnected' || st === 'failed') {
        setStatusLabel('Connection lost — tap Start to reconnect');
        setHasRemoteVideo(false);
        setHasRemoteAudio(false);
      }
    };

    const localStream = retroStreamRef.current;
    if (localStream) {
      const hasVideo = localStream.getVideoTracks().length > 0;
      const hasAudio = localStream.getAudioTracks().length > 0;
      for (const track of localStream.getTracks()) {
        pc.addTrack(track, localStream);
      }
      // Ensure 2-way receive even if local side only has video or audio
      if (!hasVideo) pc.addTransceiver('video', { direction: 'recvonly' });
      if (!hasAudio) pc.addTransceiver('audio', { direction: 'recvonly' });
    } else {
      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    return pc;
  }, [closePeerConnection, ensureRemoteAudioPlayback, partnerName, sendSignal]);

  const stopDrawLoop = useCallback(() => {
    if (drawTimerRef.current !== null) {
      window.clearInterval(drawTimerRef.current);
      drawTimerRef.current = null;
    }
  }, []);

  const stopBroadcast = useCallback(
    async (notifyPeer = true) => {
      stopDrawLoop();
      if (rawMediaStreamRef.current) {
        rawMediaStreamRef.current.getTracks().forEach((t) => t.stop());
        rawMediaStreamRef.current = null;
      }
      if (retroStreamRef.current) {
        retroStreamRef.current.getTracks().forEach((t) => t.stop());
        retroStreamRef.current = null;
      }
      if (hiddenVideoRef.current) {
        hiddenVideoRef.current.srcObject = null;
      }
      closePeerConnection();
      setBroadcasting(false);
      notifiedPartnerRef.current = false;
      setStatusLabel('Ready');

      if (notifyPeer) {
        void sendSignal('bye', { reason: 'stopped' });
      }
      await deleteDoc(doc(db, 'conversations', conversationId, 'webcamSessions', myUid)).catch(
        () => {}
      );
    },
    [closePeerConnection, conversationId, myUid, sendSignal, stopDrawLoop]
  );

  const startRetroCanvasLoop = useCallback(
    (camPreset: RetroCamPreset) => {
      stopDrawLoop();
      const cfg = RETRO_CAM_PRESETS[camPreset];
      const canvas = localCanvasRef.current;
      const video = hiddenVideoRef.current;
      if (!canvas || !video) return;

      canvas.width = cfg.width;
      canvas.height = cfg.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const intervalMs = Math.max(55, Math.round(1000 / cfg.fps));
      drawTimerRef.current = window.setInterval(() => {
        if (!video || video.readyState < 2) return;
        const activeCfg = RETRO_CAM_PRESETS[presetRef.current];
        if (canvas.width !== activeCfg.width || canvas.height !== activeCfg.height) {
          canvas.width = activeCfg.width;
          canvas.height = activeCfg.height;
        }
        ctx.imageSmoothingEnabled = !activeCfg.pixelated;
        ctx.filter =
          presetRef.current === 'classic_2002'
            ? 'contrast(1.14) saturate(0.84) sepia(0.12) brightness(1.02)'
            : 'contrast(1.08) saturate(0.92) sepia(0.05)';
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.filter = 'none';

        if (activeCfg.scanlines) {
          ctx.fillStyle = 'rgba(18, 12, 32, 0.14)';
          for (let y = 0; y < canvas.height; y += 3) {
            ctx.fillRect(0, y, canvas.width, 1);
          }
        }
        ctx.fillStyle = 'rgba(15, 10, 26, 0.58)';
        ctx.fillRect(0, canvas.height - 14, canvas.width, 14);
        ctx.fillStyle = '#e9d5ff';
        ctx.font = 'bold 9px monospace';
        const nowStr = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        ctx.fillText(`YAPOO! CAM · ${nowStr}`, 5, canvas.height - 4);
      }, intervalMs);
    },
    [stopDrawLoop]
  );

  const startOfferToPartner = useCallback(async () => {
    if (!partnerUid) return;
    const pc = createPeerConnection();
    setStatusLabel(`Calling ${partnerName}...`);
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await applyRetroBitrateCap(pc, RETRO_CAM_PRESETS[presetRef.current].maxBitrate);
      await sendSignal('offer', offer);
    } catch {
      setErrorMsg('Could not connect video call. Try again.');
    }
  }, [applyRetroBitrateCap, createPeerConnection, partnerName, partnerUid, sendSignal]);

  const startCameraStream = useCallback(
    async (nextFacing: 'user' | 'environment', wantAudio: boolean) => {
      setErrorMsg('');
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setErrorMsg('Video calls require camera access in a modern browser.');
        return;
      }
      try {
        if (rawMediaStreamRef.current) {
          rawMediaStreamRef.current.getTracks().forEach((t) => t.stop());
          rawMediaStreamRef.current = null;
        }
        const cfg = RETRO_CAM_PRESETS[presetRef.current];
        let rawStream: MediaStream;
        try {
          rawStream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: nextFacing },
              width: { ideal: 320, max: 640 },
              height: { ideal: 240, max: 480 },
              frameRate: { ideal: cfg.fps, max: 15 },
            },
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
        } catch {
          // Fallback to video-only if microphone is unavailable
          rawStream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: nextFacing },
              width: { ideal: 320, max: 640 },
              height: { ideal: 240, max: 480 },
              frameRate: { ideal: cfg.fps, max: 15 },
            },
            audio: false,
          });
        }

        rawStream.getAudioTracks().forEach((t) => {
          t.enabled = wantAudio;
        });
        rawMediaStreamRef.current = rawStream;

        const videoEl = hiddenVideoRef.current;
        if (videoEl) {
          videoEl.srcObject = rawStream;
          await videoEl.play().catch(() => {});
        }

        startRetroCanvasLoop(presetRef.current);
        const canvas = localCanvasRef.current;
        const captured =
          canvas && typeof canvas.captureStream === 'function'
            ? canvas.captureStream(cfg.fps)
            : new MediaStream(rawStream.getVideoTracks());
        rawStream.getAudioTracks().forEach((at) => {
          if (!captured.getAudioTracks().some((t) => t.id === at.id)) {
            captured.addTrack(at);
          }
        });
        retroStreamRef.current = captured;
        setBroadcasting(true);
        setStatusLabel(
          partnerSession?.active ? `Connecting to ${partnerName}...` : `Ringing ${partnerName}...`
        );

        await setDoc(doc(db, 'conversations', conversationId, 'webcamSessions', myUid), {
          uid: myUid,
          displayName: Array.from(myDisplayName || 'YaPoo Member').slice(0, 60).join(''),
          preset: presetRef.current,
          hasAudio: wantAudio && rawStream.getAudioTracks().length > 0,
          active: true,
          updatedAt: serverTimestamp(),
        });

        // Notify the other friend once when initiating the video call
        if (!notifiedPartnerRef.current && !partnerSession?.active) {
          notifiedPartnerRef.current = true;
          onNotifyPartnerCall();
        }

        // Always send offer if partner is live so 2-way video + audio connects right away
        if (partnerUid && partnerSession?.active) {
          await startOfferToPartner();
        }
      } catch {
        setErrorMsg('Please allow camera and microphone access for 2-way video calls.');
      }
    },
    [
      conversationId,
      myDisplayName,
      myUid,
      onNotifyPartnerCall,
      partnerName,
      partnerSession?.active,
      partnerUid,
      startOfferToPartner,
      startRetroCanvasLoop,
    ]
  );

  // If answering an incoming video call ring, automatically turn on local camera + mic for 2-way call
  useEffect(() => {
    if (autoStartCamera && !autoStartedRef.current) {
      autoStartedRef.current = true;
      void startCameraStream(facingMode, audioEnabled);
    }
  }, [autoStartCamera, audioEnabled, facingMode, startCameraStream]);

  // If friend is already live and we didn't autoStartCamera, auto-connect to watch & hear them
  useEffect(() => {
    if (
      !autoStartCamera &&
      partnerUid &&
      partnerSession?.active &&
      !autoConnectedRef.current &&
      !broadcasting &&
      !hasRemoteVideo
    ) {
      autoConnectedRef.current = true;
      void startOfferToPartner();
    }
  }, [autoStartCamera, partnerUid, partnerSession?.active, broadcasting, hasRemoteVideo, startOfferToPartner]);

  const handleToggleAudio = () => {
    const next = !audioEnabled;
    setAudioEnabled(next);
    if (rawMediaStreamRef.current) {
      rawMediaStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = next;
      });
    }
    if (broadcasting) {
      setDoc(doc(db, 'conversations', conversationId, 'webcamSessions', myUid), {
        uid: myUid,
        displayName: Array.from(myDisplayName || 'YaPoo Member').slice(0, 60).join(''),
        preset,
        hasAudio: next,
        active: true,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  };

  const handleToggleSpeaker = () => {
    const next = !speakerEnabled;
    setSpeakerEnabled(next);
    speakerEnabledRef.current = next;
    if (remoteVideoRef.current) {
      remoteVideoRef.current.muted = !next;
      if (next) {
        ensureRemoteAudioPlayback();
      } else {
        setNeedsAudioTap(false);
      }
    }
  };

  const handleFlipCamera = () => {
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    if (broadcasting) {
      void startCameraStream(nextFacing, audioEnabled);
    }
  };

  const handleChangePreset = (nextPreset: RetroCamPreset) => {
    setPreset(nextPreset);
    if (broadcasting) {
      startRetroCanvasLoop(nextPreset);
      if (pcRef.current) {
        void applyRetroBitrateCap(pcRef.current, RETRO_CAM_PRESETS[nextPreset].maxBitrate);
      }
      setDoc(doc(db, 'conversations', conversationId, 'webcamSessions', myUid), {
        uid: myUid,
        displayName: Array.from(myDisplayName || 'YaPoo Member').slice(0, 60).join(''),
        preset: nextPreset,
        hasAudio: audioEnabled,
        active: true,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  };

  const handleSnapToChat = async () => {
    if (!localCanvasRef.current || !broadcasting || !canSendSnapshot || snapping) return;
    setSnapping(true);
    try {
      const payload = encodeRetroCanvasSnapshot(localCanvasRef.current, 'RetroCam photo');
      await onSendSnapshot(payload);
    } finally {
      setSnapping(false);
    }
  };

  // Listen for incoming WebRTC signaling documents addressed to myUid
  useEffect(() => {
    if (!partnerUid) return;
    const signalsRef = collection(db, 'conversations', conversationId, 'rtcSignals');
    const q = query(signalsRef, where('toUid', '==', myUid));
    const unsub = onSnapshot(
      q,
      async (snap) => {
        for (const docSnap of snap.docs) {
          if (processedSignalsRef.current.has(docSnap.id)) continue;
          processedSignalsRef.current.add(docSnap.id);

          const sig = docSnap.data() as Omit<RtcSignal, 'id'>;
          if (sig.fromUid !== partnerUid) continue;

          try {
            const parsed = JSON.parse(sig.payload);
            if (sig.kind === 'offer') {
              // Polite-peer glare resolution: if impolite peer already sent an offer, ignore simultaneous collision
              if (
                pcRef.current &&
                pcRef.current.signalingState === 'have-local-offer' &&
                !isPolitePeer
              ) {
                continue;
              }
              const pc = createPeerConnection();
              await pc.setRemoteDescription(new RTCSessionDescription(parsed));
              for (const cand of pendingIceRef.current) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              }
              pendingIceRef.current = [];
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await applyRetroBitrateCap(pc, RETRO_CAM_PRESETS[presetRef.current].maxBitrate);
              await sendSignal('answer', answer);
            } else if (sig.kind === 'answer') {
              const pc = pcRef.current;
              if (pc && pc.signalingState === 'have-local-offer') {
                await pc.setRemoteDescription(new RTCSessionDescription(parsed));
                for (const cand of pendingIceRef.current) {
                  await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                }
                pendingIceRef.current = [];
              }
            } else if (sig.kind === 'ice') {
              const pc = pcRef.current;
              if (pc && pc.remoteDescription) {
                await pc.addIceCandidate(new RTCIceCandidate(parsed)).catch(() => {});
              } else {
                pendingIceRef.current.push(parsed);
              }
            } else if (sig.kind === 'bye') {
              closePeerConnection();
              setStatusLabel(`${partnerName} left the video call`);
            }
          } catch {
            // Ignore stale or malformed SDP
          } finally {
            deleteDoc(doc(db, 'conversations', conversationId, 'rtcSignals', docSnap.id)).catch(
              () => {}
            );
          }
        }
      },
      () => {
        // Ignore transient signal listener errors
      }
    );

    return () => unsub();
  }, [
    applyRetroBitrateCap,
    closePeerConnection,
    conversationId,
    createPeerConnection,
    isPolitePeer,
    myUid,
    partnerName,
    partnerUid,
    sendSignal,
  ]);

  // Clean up tracks & presence on unmount
  useEffect(() => {
    return () => {
      void stopBroadcast(true);
    };
  }, [stopBroadcast]);

  const activeCfg = RETRO_CAM_PRESETS[preset];
  const bothActive = broadcasting && hasRemoteVideo;

  return (
    <div
      className={minimized ? 'webcam-floating-shell' : 'modal-backdrop webcam-backdrop'}
      role="dialog"
      aria-modal={!minimized}
      aria-label="YaPoo! Video Call"
    >
      <div className={`modal-card webcam-modal-card ${minimized ? 'minimized' : ''}`}>
        {/* Header Bar */}
        <div className="webcam-titlebar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span className={`webcam-led ${broadcasting || hasRemoteVideo ? 'live' : ''}`} />
            <div style={{ minWidth: 0 }}>
              <div className="webcam-title-text">{partnerName}</div>
              {!minimized && (
                <div className="webcam-header-sub">
                  {statusLabel}
                  {hasRemoteAudio ? ' · 2-Way Audio' : ''}
                </div>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            {!minimized && bothActive && (
              <button
                type="button"
                className="webcam-close-btn"
                onClick={() => setLayoutMode((m) => (m === 'split' ? 'pip' : 'split'))}
                title={layoutMode === 'split' ? 'Switch to Picture-in-Picture' : 'Show Both Cameras Side-by-Side'}
                aria-label="Switch video layout"
              >
                {layoutMode === 'split' ? <PictureInPicture2 size={15} /> : <Columns2 size={15} />}
              </button>
            )}

            <button
              type="button"
              className="webcam-close-btn"
              onClick={onToggleMinimize}
              title={minimized ? 'Expand Video Call' : 'Minimize to switch chats while staying on video'}
              aria-label={minimized ? 'Expand Video Call' : 'Minimize Video Call'}
              id="webcam-minimize-btn"
            >
              {minimized ? <Maximize2 size={15} /> : <Minimize2 size={15} />}
            </button>

            <button
              type="button"
              className="webcam-close-btn"
              onClick={() => {
                void stopBroadcast(true).finally(onClose);
              }}
              title="End Video Call"
              aria-label="End Video Call"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Hidden raw camera capture video element */}
        <video ref={hiddenVideoRef} muted playsInline style={{ display: 'none' }} />

        {/* Dual-Camera Video Stage (stays mounted even when minimized so video & 2-way audio never drop!) */}
        <div
          className={`webcam-video-stage ${
            minimized
              ? 'is-minimized'
              : bothActive && layoutMode === 'split'
                ? 'is-split'
                : 'is-focus'
          } ${activeCfg.scanlines ? 'crt-scanlines' : ''}`}
          onClick={minimized ? onToggleMinimize : undefined}
        >
          {/* Friend's Camera Tile */}
          <div
            className={`webcam-feed-tile remote-tile ${
              hasRemoteVideo ? 'active' : 'inactive'
            }`}
          >
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              muted={!speakerEnabled}
              className="webcam-feed-media"
            />
            {hasRemoteVideo && !minimized && (
              <span className="webcam-tile-tag">{partnerName}</span>
            )}
          </div>

          {/* Your Own Camera Tile */}
          <div
            className={`webcam-feed-tile local-tile ${
              broadcasting ? 'active' : 'inactive'
            } ${bothActive && (layoutMode === 'pip' || minimized) ? 'as-pip' : ''}`}
          >
            <canvas
              ref={localCanvasRef}
              className={`webcam-feed-media ${activeCfg.pixelated ? 'pixelated' : ''}`}
            />
            {broadcasting && !minimized && (
              <span className="webcam-tile-tag">You</span>
            )}
          </div>

          {/* Tap-to-unmute helper if mobile browser blocks autoplay audio */}
          {needsAudioTap && hasRemoteAudio && (
            <button
              type="button"
              className="webcam-audio-tap-pill"
              onClick={(e) => {
                e.stopPropagation();
                ensureRemoteAudioPlayback();
              }}
            >
              <Volume2 size={14} /> Tap to hear {partnerName}
            </button>
          )}

          {/* Waiting pill when your camera is on and friend hasn't joined yet */}
          {broadcasting && !hasRemoteVideo && !minimized && (
            <div className="webcam-floating-pill">
              Ringing {partnerName}... (you can minimize to browse chats)
            </div>
          )}

          {/* Friendly empty state before starting */}
          {!broadcasting && !hasRemoteVideo && (
            <div className="webcam-placeholder">
              <div className="webcam-placeholder-icon">
                <Video size={26} color="#ffffff" />
              </div>
              {!minimized && (
                <>
                  <h4 style={{ margin: '10px 0 4px', color: '#ffffff', fontSize: '0.98rem' }}>
                    {partnerSession?.active
                      ? `${partnerName} is live!`
                      : `Video Call with ${partnerName}`}
                  </h4>
                  <p style={{ margin: 0, fontSize: '0.79rem', color: '#d8c8f6', maxWidth: 270 }}>
                    {partnerSession?.active
                      ? 'Tap Start Camera below to share your camera & 2-way voice.'
                      : `Tap Start Camera to notify ${partnerName} and start a retro 2-way video & voice call.`}
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        {/* Minimized Quick Dock Bar (switch chats while staying on call!) */}
        {minimized ? (
          <div className="webcam-mini-bar">
            <button
              type="button"
              className={`webcam-mini-btn ${!audioEnabled ? 'muted' : ''}`}
              onClick={handleToggleAudio}
              title={audioEnabled ? 'Mute mic' : 'Unmute mic'}
            >
              {audioEnabled ? <Mic size={14} /> : <MicOff size={14} />}
            </button>
            <button
              type="button"
              className={`webcam-mini-btn ${!speakerEnabled ? 'muted' : ''}`}
              onClick={handleToggleSpeaker}
              title={speakerEnabled ? 'Mute speaker' : 'Unmute speaker'}
            >
              {speakerEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            </button>
            <button
              type="button"
              className="webcam-mini-btn"
              onClick={onSwitchToCallChat}
              title={`Open chat with ${partnerName}`}
            >
              <MessageSquare size={14} />
            </button>
            <button
              type="button"
              className="webcam-mini-btn end"
              onClick={() => {
                void stopBroadcast(true).finally(onClose);
              }}
              title="End call"
            >
              <PhoneOff size={14} />
            </button>
          </div>
        ) : (
          <>
            {/* Retro Look Selector */}
            <div className="webcam-look-bar" role="group" aria-label="Retro video look">
              {(Object.keys(RETRO_CAM_PRESETS) as RetroCamPreset[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  className={`webcam-look-chip ${preset === key ? 'active' : ''}`}
                  onClick={() => handleChangePreset(key)}
                >
                  {RETRO_CAM_PRESETS[key].label}
                </button>
              ))}
            </div>

            {errorMsg && (
              <p
                role="alert"
                style={{
                  margin: '4px 14px 4px',
                  fontSize: '0.78rem',
                  color: '#fca5a5',
                  textAlign: 'center',
                }}
              >
                {errorMsg}
              </p>
            )}

            {/* Simple, Thumb-Friendly Call Controls */}
            <div className="webcam-controls-dock">
              {!broadcasting ? (
                <button
                  type="button"
                  className="webcam-call-cta start"
                  onClick={() => void startCameraStream(facingMode, audioEnabled)}
                  id="start-retro-webcam-btn"
                >
                  <Video size={18} />
                  <span>Start Camera</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="webcam-call-cta stop"
                  onClick={() => void stopBroadcast(true).finally(onClose)}
                  id="stop-retro-webcam-btn"
                >
                  <PhoneOff size={18} />
                  <span>End</span>
                </button>
              )}

              <button
                type="button"
                className={`webcam-circle-btn ${!audioEnabled ? 'muted' : ''}`}
                onClick={handleToggleAudio}
                title={audioEnabled ? 'Mute microphone' : 'Unmute microphone'}
                aria-label={audioEnabled ? 'Mute microphone' : 'Unmute microphone'}
              >
                {audioEnabled ? <Mic size={17} /> : <MicOff size={17} />}
                <span>{audioEnabled ? 'Mic' : 'Muted'}</span>
              </button>

              <button
                type="button"
                className={`webcam-circle-btn ${!speakerEnabled ? 'muted' : ''}`}
                onClick={handleToggleSpeaker}
                title={speakerEnabled ? 'Mute friend audio' : 'Unmute friend audio'}
                aria-label={speakerEnabled ? 'Mute speaker' : 'Unmute speaker'}
              >
                {speakerEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
                <span>{speakerEnabled ? 'Audio' : 'Silent'}</span>
              </button>

              {broadcasting && (
                <button
                  type="button"
                  className="webcam-circle-btn"
                  onClick={handleFlipCamera}
                  title="Flip front/back camera"
                  aria-label="Flip camera"
                >
                  <SwitchCamera size={17} />
                  <span>Flip</span>
                </button>
              )}

              {broadcasting && canSendSnapshot && (
                <button
                  type="button"
                  className="webcam-circle-btn"
                  onClick={handleSnapToChat}
                  disabled={snapping}
                  title="Send a retro snapshot to chat"
                  aria-label="Send snapshot to chat"
                  id="webcam-snapshot-btn"
                >
                  <Camera size={17} />
                  <span>{snapping ? '...' : 'Snap'}</span>
                </button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
