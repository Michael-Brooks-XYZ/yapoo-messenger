import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Eye,
  Mic,
  MicOff,
  PhoneOff,
  Radio,
  Sparkles,
  Video,
  VideoOff,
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
  sublabel: string;
  width: number;
  height: number;
  fps: number;
  maxBitrate: number;
  scanlines: boolean;
  pixelated: boolean;
}

const RETRO_CAM_PRESETS: Record<RetroCamPreset, RetroCamConfig> = {
  classic_2002: {
    label: 'Classic 2002',
    sublabel: '160×120 · 8 fps · 56K/DSL',
    width: 160,
    height: 120,
    fps: 8,
    maxBitrate: 80_000,
    scanlines: true,
    pixelated: true,
  },
  super_2005: {
    label: 'RetroCam 2005',
    sublabel: '240×180 · 12 fps · Retro CCD',
    width: 240,
    height: 180,
    fps: 12,
    maxBitrate: 140_000,
    scanlines: true,
    pixelated: false,
  },
  clear_retro: {
    label: 'Clear Retro',
    sublabel: '320×240 · 15 fps · Broadband',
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
  onSendSnapshot,
  onClose,
}: RetroWebcamModalProps) {
  const [preset, setPreset] = useState<RetroCamPreset>('super_2005');
  const [broadcasting, setBroadcasting] = useState(false);
  const [watchingRemote, setWatchingRemote] = useState(false);
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [crtOverlay, setCrtOverlay] = useState(true);
  const [connectionState, setConnectionState] = useState<string>('Standby');
  const [errorMsg, setErrorMsg] = useState('');
  const [snapping, setSnapping] = useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);

  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null);
  const localCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);

  const rawMediaStreamRef = useRef<MediaStream | null>(null);
  const retroStreamRef = useRef<MediaStream | null>(null);
  const drawTimerRef = useRef<number | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const processedSignalsRef = useRef<Set<string>>(new Set());
  const presetRef = useRef<RetroCamPreset>(preset);
  presetRef.current = preset;
  const crtOverlayRef = useRef<boolean>(crtOverlay);
  crtOverlayRef.current = crtOverlay;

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

  const closePeerConnection = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    pendingIceRef.current = [];
    setHasRemoteVideo(false);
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
      const stream = ev.streams[0];
      if (remoteVideoRef.current && stream) {
        remoteVideoRef.current.srcObject = stream;
        setHasRemoteVideo(true);
        setWatchingRemote(true);
        setConnectionState(`Receiving ${partnerName}'s Retro Cam`);
      }
    };

    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') {
        setConnectionState(`Connected to ${partnerName} (P2P Retro)`);
      } else if (st === 'connecting') {
        setConnectionState(`Connecting to ${partnerName}...`);
      } else if (st === 'disconnected' || st === 'failed') {
        setConnectionState('Connection interrupted — click Reconnect or Restart Cam');
        setHasRemoteVideo(false);
      }
    };

    const localStream = retroStreamRef.current;
    if (localStream) {
      for (const track of localStream.getTracks()) {
        pc.addTrack(track, localStream);
      }
    } else {
      // One-way viewer mode (classic "View Webcam" without turning on local camera)
      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    return pc;
  }, [closePeerConnection, partnerName, sendSignal]);

  const stopDrawLoop = useCallback(() => {
    if (drawTimerRef.current !== null) {
      window.clearInterval(drawTimerRef.current);
      drawTimerRef.current = null;
    }
  }, []);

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
        // Classic slightly desaturated warm early-2000s CCD webcam tint
        ctx.filter =
          presetRef.current === 'classic_2002'
            ? 'contrast(1.14) saturate(0.84) sepia(0.12) brightness(1.02)'
            : 'contrast(1.08) saturate(0.92) sepia(0.05)';
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.filter = 'none';

        // Subtle CRT scanlines + retro timestamp watermark
        if (crtOverlayRef.current && activeCfg.scanlines) {
          ctx.fillStyle = 'rgba(18, 12, 32, 0.14)';
          for (let y = 0; y < canvas.height; y += 3) {
            ctx.fillRect(0, y, canvas.width, 1);
          }
        }
        ctx.fillStyle = 'rgba(15, 10, 26, 0.62)';
        ctx.fillRect(0, canvas.height - 15, canvas.width, 15);
        ctx.fillStyle = '#e9d5ff';
        ctx.font = 'bold 9px monospace';
        const nowStr = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        ctx.fillText(`YAPOO! CAM · ${activeCfg.fps}FPS · ${nowStr}`, 5, canvas.height - 4);
      }, intervalMs);
    },
    [stopDrawLoop]
  );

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
      setWatchingRemote(false);
      setConnectionState('Standby');

      if (notifyPeer) {
        void sendSignal('bye', { reason: 'stopped' });
      }
      await deleteDoc(doc(db, 'conversations', conversationId, 'webcamSessions', myUid)).catch(
        () => {}
      );
    },
    [closePeerConnection, conversationId, myUid, sendSignal, stopDrawLoop]
  );

  const startOfferToPartner = useCallback(async () => {
    if (!partnerUid) return;
    const pc = createPeerConnection();
    setConnectionState(`Calling ${partnerName}'s RetroCam...`);
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await applyRetroBitrateCap(pc, RETRO_CAM_PRESETS[presetRef.current].maxBitrate);
      await sendSignal('offer', offer);
    } catch {
      setErrorMsg('Could not establish peer connection. Try restarting webcam.');
    }
  }, [applyRetroBitrateCap, createPeerConnection, partnerName, partnerUid, sendSignal]);

  const handleStartBroadcast = async () => {
    setErrorMsg('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg('Webcam capture requires a modern browser over HTTPS or localhost.');
      return;
    }
    try {
      const cfg = RETRO_CAM_PRESETS[preset];
      const rawStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 320, max: 640 },
          height: { ideal: 240, max: 480 },
          frameRate: { ideal: cfg.fps, max: 15 },
        },
        audio: audioEnabled,
      });
      rawMediaStreamRef.current = rawStream;

      const videoEl = hiddenVideoRef.current;
      if (videoEl) {
        videoEl.srcObject = rawStream;
        await videoEl.play().catch(() => {});
      }

      startRetroCanvasLoop(preset);
      const canvas = localCanvasRef.current;
      const captured = canvas && typeof canvas.captureStream === 'function'
        ? canvas.captureStream(cfg.fps)
        : rawStream;
      if (audioEnabled) {
        rawStream.getAudioTracks().forEach((at) => captured.addTrack(at));
      }
      retroStreamRef.current = captured;
      setBroadcasting(true);
      setConnectionState(
        partnerUid
          ? `Broadcasting Retro Cam (${cfg.width}×${cfg.height} · ${cfg.fps} fps)`
          : `Solo Retro Cam Preview (${cfg.width}×${cfg.height} · ${cfg.fps} fps)`
      );

      await setDoc(doc(db, 'conversations', conversationId, 'webcamSessions', myUid), {
        uid: myUid,
        displayName: Array.from(myDisplayName || 'YaPoo Member').slice(0, 60).join(''),
        preset,
        hasAudio: audioEnabled,
        active: true,
        updatedAt: serverTimestamp(),
      });

      if (partnerUid && partnerSession?.active) {
        await startOfferToPartner();
      }
    } catch {
      setErrorMsg(
        'Camera permission was denied or no webcam was found on this device.'
      );
    }
  };

  const handleWatchPartnerCam = async () => {
    if (!partnerUid || !partnerSession?.active) return;
    setErrorMsg('');
    setWatchingRemote(true);
    await startOfferToPartner();
  };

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
      const payload = encodeRetroCanvasSnapshot(
        localCanvasRef.current,
        `Retro YaPoo! Cam (${RETRO_CAM_PRESETS[preset].label})`
      );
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
              setWatchingRemote(false);
              setConnectionState(`${partnerName} stopped broadcasting`);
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

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="YaPoo! RetroCam"
    >
      <div className="modal-card webcam-modal-card">
        {/* Classic Glossy YaPoo! RetroCam Titlebar */}
        <div className="webcam-titlebar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className={`webcam-led ${broadcasting || hasRemoteVideo ? 'live' : ''}`} />
            <span className="webcam-title-text">
              YaPoo! RetroCam — {partnerUid ? partnerName : 'Retro Preview'}
            </span>
          </div>
          <button
            type="button"
            className="webcam-close-btn"
            onClick={() => {
              void stopBroadcast(true).finally(onClose);
            }}
            aria-label="Close Webcam"
          >
            <X size={15} />
          </button>
        </div>

        {/* Hidden raw camera capture video element */}
        <video ref={hiddenVideoRef} muted playsInline style={{ display: 'none' }} />

        {/* Dual Retro Screens */}
        <div className={`webcam-stage ${partnerUid ? 'two-up' : 'single'}`}>
          {partnerUid && (
            <div className="webcam-screen-box">
              <div className="webcam-screen-label">
                <span>{partnerName}</span>
                {partnerSession?.active ? (
                  <span className="webcam-live-pill">LIVE</span>
                ) : (
                  <span className="webcam-idle-pill">OFFLINE</span>
                )}
              </div>
              <div className={`webcam-viewport ${crtOverlay ? 'crt-scanlines' : ''}`}>
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="webcam-remote-video"
                  style={{ display: hasRemoteVideo ? 'block' : 'none' }}
                />
                {!hasRemoteVideo && (
                  <div className="webcam-placeholder">
                    <Video size={26} color="#a78bfa" />
                    <p style={{ margin: '6px 0 0', fontSize: '0.78rem' }}>
                      {partnerSession?.active
                        ? `${partnerName} is broadcasting (${RETRO_CAM_PRESETS[partnerSession.preset]?.sublabel || 'Retro Cam'})`
                        : `Waiting for ${partnerName} to start their webcam...`}
                    </p>
                    {partnerSession?.active && !watchingRemote && (
                      <button
                        type="button"
                        className="primary-btn"
                        style={{ marginTop: 10, padding: '6px 12px', fontSize: '0.76rem' }}
                        onClick={handleWatchPartnerCam}
                        id="watch-partner-cam-btn"
                      >
                        <Eye size={13} /> View Friend&apos;s Cam
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="webcam-screen-box">
            <div className="webcam-screen-label">
              <span>My RetroCam ({activeCfg.width}×{activeCfg.height})</span>
              {broadcasting ? (
                <span className="webcam-live-pill">ON AIR</span>
              ) : (
                <span className="webcam-idle-pill">STANDBY</span>
              )}
            </div>
            <div className={`webcam-viewport ${crtOverlay ? 'crt-scanlines' : ''}`}>
              <canvas
                ref={localCanvasRef}
                className={`webcam-local-canvas ${activeCfg.pixelated ? 'pixelated' : ''}`}
                style={{ display: broadcasting ? 'block' : 'none' }}
              />
              {!broadcasting && (
                <div className="webcam-placeholder">
                  <Radio size={26} color="#a78bfa" />
                  <p style={{ margin: '6px 0 0', fontSize: '0.78rem' }}>
                    Authentic low-res early-2000s webcam ({activeCfg.sublabel})
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Retro Quality Preset Selector */}
        <div className="webcam-preset-bar">
          {(Object.keys(RETRO_CAM_PRESETS) as RetroCamPreset[]).map((key) => {
            const cfg = RETRO_CAM_PRESETS[key];
            return (
              <button
                key={key}
                type="button"
                className={`webcam-preset-btn ${preset === key ? 'active' : ''}`}
                onClick={() => handleChangePreset(key)}
              >
                <strong>{cfg.label}</strong>
                <span>{cfg.sublabel}</span>
              </button>
            );
          })}
        </div>

        {errorMsg && (
          <p role="alert" style={{ margin: '8px 0 0', fontSize: '0.78rem', color: 'var(--buzz)' }}>
            {errorMsg}
          </p>
        )}

        {/* Controls Footer */}
        <div className="webcam-controls-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            {!broadcasting ? (
              <button
                type="button"
                className="primary-btn"
                onClick={handleStartBroadcast}
                id="start-retro-webcam-btn"
              >
                <Video size={14} /> Start My Webcam
              </button>
            ) : (
              <button
                type="button"
                className="buzz-btn"
                onClick={() => void stopBroadcast(true)}
                id="stop-retro-webcam-btn"
              >
                <PhoneOff size={14} /> Stop Cam
              </button>
            )}

            <button
              type="button"
              className="ghost-btn"
              onClick={handleToggleAudio}
              title={audioEnabled ? 'Mute mic' : 'Enable mic audio'}
            >
              {audioEnabled ? <Mic size={14} /> : <MicOff size={14} />}
              {audioEnabled ? 'Mic On' : 'Silent Cam'}
            </button>

            <button
              type="button"
              className="ghost-btn"
              onClick={() => setCrtOverlay((v) => !v)}
              title="Toggle classic CRT scanline filter"
            >
              <Sparkles size={14} />
              {crtOverlay ? 'CRT On' : 'CRT Off'}
            </button>

            {broadcasting && canSendSnapshot && (
              <button
                type="button"
                className="ghost-btn"
                onClick={handleSnapToChat}
                disabled={snapping}
                title="Capture a retro low-res snapshot and send encrypted to chat"
                id="webcam-snapshot-btn"
              >
                <Camera size={14} />
                {snapping ? 'Sending...' : 'Snap to Chat'}
              </button>
            )}
          </div>

          <span className="webcam-status-text">
            {broadcasting ? <Video size={12} /> : <VideoOff size={12} />} {connectionState}
          </span>
        </div>
      </div>
    </div>
  );
}
