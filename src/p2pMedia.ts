// 100% Peer-to-Peer Encrypted Media Transfer over WebRTC RTCDataChannel
// - Uses ephemeral Firestore rtcSignals (m_offer / m_answer / m_ice / m_bye) strictly for WebRTC handshake
// - Media bytes NEVER touch the server or Firestore: double-encrypted (WebRTC DTLS + PQ-E2EE AES-256-GCM)
// - Automatically flushes queued transfers and answers on-demand media fetch requests when peers connect

import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { decryptMessagePayload, encryptMessagePayload } from './crypto/pqe2ee';
import { parseDecryptedMediaPayload } from './media';
import {
  getLocalP2pMedia,
  listPendingP2pTransfers,
  removePendingP2pTransfer,
  saveLocalP2pMedia,
} from './p2pMediaStore';
import type { MediaPayload, RtcSignal } from './types';

export type P2pConnectionStatus = 'idle' | 'connecting' | 'connected';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const CHUNK_SIZE = 14_000; // Safe below WebRTC 16 KB SCTP chunk ceiling

type DataChannelPacket =
  | {
      type: 'media_chunk';
      mediaId: string;
      senderUid: string;
      iv: string;
      chunkIndex: number;
      totalChunks: number;
      data: string;
    }
  | {
      type: 'media_ack';
      mediaId: string;
    }
  | {
      type: 'media_request';
      mediaId: string;
    };

export interface P2pMediaMetadataCard {
  p2pMedia: true;
  mediaId: string;
  mediaType: 'image' | 'audio';
  mimeType: string;
  caption: string;
  width?: number;
  height?: number;
  originalBytes: number;
  optimizedBytes: number;
  fileName?: string;
}

export function parseP2pMediaCard(plaintextJson: string): P2pMediaMetadataCard | null {
  try {
    const parsed = JSON.parse(plaintextJson) as Partial<P2pMediaMetadataCard>;
    if (
      parsed.p2pMedia === true &&
      typeof parsed.mediaId === 'string' &&
      (parsed.mediaType === 'image' || parsed.mediaType === 'audio')
    ) {
      return {
        p2pMedia: true,
        mediaId: parsed.mediaId,
        mediaType: parsed.mediaType,
        mimeType: String(parsed.mimeType || ''),
        caption: String(parsed.caption || ''),
        width: typeof parsed.width === 'number' ? parsed.width : undefined,
        height: typeof parsed.height === 'number' ? parsed.height : undefined,
        originalBytes: typeof parsed.originalBytes === 'number' ? parsed.originalBytes : 0,
        optimizedBytes: typeof parsed.optimizedBytes === 'number' ? parsed.optimizedBytes : 0,
        fileName: typeof parsed.fileName === 'string' ? parsed.fileName : undefined,
      };
    }
  } catch {
    // not a P2P media card
  }
  return null;
}

export class P2pMediaPeer {
  private readonly conversationId: string;
  private readonly myUid: string;
  private readonly partnerUid: string;
  private readonly getCek: () => Uint8Array | null;
  private readonly onStatusChange: (status: P2pConnectionStatus) => void;
  private readonly onMediaReceived: (mediaId: string, payload: MediaPayload) => void;

  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private unsubSignals: Unsubscribe | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private processedSignals = new Set<string>();
  private incomingBuffers = new Map<
    string,
    { senderUid: string; iv: string; totalChunks: number; chunks: string[]; received: number }
  >();
  private destroyed = false;
  private status: P2pConnectionStatus = 'idle';

  constructor(opts: {
    conversationId: string;
    myUid: string;
    partnerUid: string;
    getCek: () => Uint8Array | null;
    onStatusChange: (status: P2pConnectionStatus) => void;
    onMediaReceived: (mediaId: string, payload: MediaPayload) => void;
  }) {
    this.conversationId = opts.conversationId;
    this.myUid = opts.myUid;
    this.partnerUid = opts.partnerUid;
    this.getCek = opts.getCek;
    this.onStatusChange = opts.onStatusChange;
    this.onMediaReceived = opts.onMediaReceived;
  }

  private setStatus(next: P2pConnectionStatus): void {
    if (this.status !== next) {
      this.status = next;
      this.onStatusChange(next);
    }
  }

  private async sendSignal(
    kind: 'm_offer' | 'm_answer' | 'm_ice' | 'm_bye',
    payloadObj: unknown
  ): Promise<void> {
    if (this.destroyed) return;
    try {
      await addDoc(collection(db, 'conversations', this.conversationId, 'rtcSignals'), {
        fromUid: this.myUid,
        toUid: this.partnerUid,
        kind,
        payload: JSON.stringify(payloadObj),
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal
    }
  }

  private setupDataChannel(channel: RTCDataChannel): void {
    this.dc = channel;
    channel.onopen = () => {
      if (this.destroyed) return;
      this.setStatus('connected');
      void this.flushPendingTransfers();
    };
    channel.onclose = () => {
      if (!this.destroyed) {
        this.setStatus('idle');
      }
    };
    channel.onerror = () => {
      if (!this.destroyed) {
        this.setStatus('idle');
      }
    };
    channel.onmessage = (ev) => {
      if (typeof ev.data !== 'string') return;
      try {
        const packet = JSON.parse(ev.data) as DataChannelPacket;
        void this.handlePacket(packet);
      } catch {
        // Ignore malformed packets
      }
    };
  }

  private ensurePeerConnection(): RTCPeerConnection {
    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.ondatachannel = null;
      this.pc.onconnectionstatechange = null;
      this.pc.close();
    }
    this.pendingIce = [];
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pc = pc;

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        void this.sendSignal('m_ice', ev.candidate.toJSON());
      }
    };

    pc.ondatachannel = (ev) => {
      this.setupDataChannel(ev.channel);
    };

    pc.onconnectionstatechange = () => {
      if (this.destroyed) return;
      if (pc.connectionState === 'connected' && this.dc?.readyState === 'open') {
        this.setStatus('connected');
      } else if (pc.connectionState === 'connecting') {
        this.setStatus('connecting');
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        this.setStatus('idle');
      }
    };

    return pc;
  }

  public start(): void {
    if (this.destroyed) return;
    const signalsRef = collection(db, 'conversations', this.conversationId, 'rtcSignals');
    const q = query(signalsRef, where('toUid', '==', this.myUid));

    this.unsubSignals = onSnapshot(
      q,
      async (snap) => {
        if (this.destroyed) return;
        for (const docSnap of snap.docs) {
          if (this.processedSignals.has(docSnap.id)) continue;
          const sig = docSnap.data() as Omit<RtcSignal, 'id'> & { kind: string };
          if (
            sig.fromUid !== this.partnerUid ||
            !['m_offer', 'm_answer', 'm_ice', 'm_bye'].includes(sig.kind)
          ) {
            continue;
          }
          this.processedSignals.add(docSnap.id);

          try {
            const parsed = JSON.parse(sig.payload);
            if (sig.kind === 'm_offer') {
              // Deterministic glare tie-break if both peers sent offers simultaneously
              const isPolite = this.myUid > this.partnerUid;
              if (
                this.pc &&
                this.pc.signalingState === 'have-local-offer' &&
                !isPolite
              ) {
                continue;
              }
              this.setStatus('connecting');
              const pc = this.ensurePeerConnection();
              await pc.setRemoteDescription(new RTCSessionDescription(parsed));
              for (const cand of this.pendingIce) {
                await pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
              }
              this.pendingIce = [];
              const answer = await pc.createAnswer();
              await pc.setLocalDescription(answer);
              await this.sendSignal('m_answer', answer);
            } else if (sig.kind === 'm_answer') {
              if (this.pc && this.pc.signalingState === 'have-local-offer') {
                await this.pc.setRemoteDescription(new RTCSessionDescription(parsed));
                for (const cand of this.pendingIce) {
                  await this.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
                }
                this.pendingIce = [];
              }
            } else if (sig.kind === 'm_ice') {
              if (this.pc && this.pc.remoteDescription) {
                await this.pc.addIceCandidate(new RTCIceCandidate(parsed)).catch(() => {});
              } else {
                this.pendingIce.push(parsed);
              }
            } else if (sig.kind === 'm_bye') {
              this.dc?.close();
              this.dc = null;
              this.pc?.close();
              this.pc = null;
              this.setStatus('idle');
            }
          } catch {
            // Ignore stale signaling frames
          } finally {
            deleteDoc(doc(db, 'conversations', this.conversationId, 'rtcSignals', docSnap.id)).catch(
              () => {}
            );
          }
        }
      },
      () => {
        // Non-fatal
      }
    );

    // Deterministic initiator starts handshake automatically when opening the DM
    if (this.myUid < this.partnerUid) {
      void this.connect();
    }
  }

  public async connect(): Promise<void> {
    if (this.destroyed) return;
    if (this.dc && this.dc.readyState === 'open') {
      this.setStatus('connected');
      return;
    }
    this.setStatus('connecting');
    try {
      const pc = this.ensurePeerConnection();
      const channel = pc.createDataChannel('yapoo-p2p-media', { ordered: true });
      this.setupDataChannel(channel);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await this.sendSignal('m_offer', offer);
    } catch {
      this.setStatus('idle');
    }
  }

  public isConnected(): boolean {
    return Boolean(this.dc && this.dc.readyState === 'open');
  }

  public async sendMediaToPeer(mediaId: string, payload: MediaPayload): Promise<boolean> {
    const cek = this.getCek();
    if (!cek || !this.dc || this.dc.readyState !== 'open') {
      if (this.status === 'idle') {
        void this.connect();
      }
      return false;
    }

    try {
      const encrypted = await encryptMessagePayload(
        cek,
        JSON.stringify(payload),
        this.conversationId,
        this.myUid
      );
      const cipher = encrypted.ciphertext;
      const totalChunks = Math.max(1, Math.ceil(cipher.length / CHUNK_SIZE));

      for (let i = 0; i < totalChunks; i += 1) {
        if (!this.dc || this.dc.readyState !== 'open') return false;
        // Backpressure guard so large photos never overflow SCTP send buffer
        while (this.dc.bufferedAmount > 256 * 1024) {
          await new Promise((r) => window.setTimeout(r, 25));
          if (!this.dc || this.dc.readyState !== 'open') return false;
        }
        const packet: DataChannelPacket = {
          type: 'media_chunk',
          mediaId,
          senderUid: this.myUid,
          iv: encrypted.iv,
          chunkIndex: i,
          totalChunks,
          data: cipher.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE),
        };
        this.dc.send(JSON.stringify(packet));
      }
      return true;
    } catch {
      return false;
    }
  }

  public requestMediaFromPeer(mediaId: string): void {
    if (!this.dc || this.dc.readyState !== 'open') {
      void this.connect();
      return;
    }
    const packet: DataChannelPacket = {
      type: 'media_request',
      mediaId,
    };
    try {
      this.dc.send(JSON.stringify(packet));
    } catch {
      // ignore
    }
  }

  private async flushPendingTransfers(): Promise<void> {
    const pending = await listPendingP2pTransfers(this.conversationId);
    for (const item of pending) {
      if (!this.isConnected()) break;
      const localMedia = await getLocalP2pMedia(item.mediaId);
      if (localMedia) {
        await this.sendMediaToPeer(item.mediaId, localMedia);
      } else {
        await removePendingP2pTransfer(item.mediaId);
      }
    }
  }

  private async handlePacket(packet: DataChannelPacket): Promise<void> {
    if (packet.type === 'media_ack') {
      await removePendingP2pTransfer(packet.mediaId);
      return;
    }

    if (packet.type === 'media_request') {
      const local = await getLocalP2pMedia(packet.mediaId);
      if (local) {
        await this.sendMediaToPeer(packet.mediaId, local);
      }
      return;
    }

    if (packet.type === 'media_chunk') {
      if (packet.totalChunks <= 0 || packet.totalChunks > 200) return;
      let buf = this.incomingBuffers.get(packet.mediaId);
      if (!buf) {
        buf = {
          senderUid: packet.senderUid,
          iv: packet.iv,
          totalChunks: packet.totalChunks,
          chunks: new Array<string>(packet.totalChunks).fill(''),
          received: 0,
        };
        this.incomingBuffers.set(packet.mediaId, buf);
      }
      if (!buf.chunks[packet.chunkIndex]) {
        buf.chunks[packet.chunkIndex] = packet.data;
        buf.received += 1;
      }

      if (buf.received >= buf.totalChunks) {
        this.incomingBuffers.delete(packet.mediaId);
        const cek = this.getCek();
        if (!cek) return;
        try {
          const fullCiphertext = buf.chunks.join('');
          const plaintext = await decryptMessagePayload(
            cek,
            fullCiphertext,
            buf.iv,
            this.conversationId,
            buf.senderUid
          );
          const payload = parseDecryptedMediaPayload(plaintext);
          if (payload) {
            await saveLocalP2pMedia(packet.mediaId, this.conversationId, payload);
            this.onMediaReceived(packet.mediaId, payload);
            if (this.dc && this.dc.readyState === 'open') {
              const ack: DataChannelPacket = { type: 'media_ack', mediaId: packet.mediaId };
              this.dc.send(JSON.stringify(ack));
            }
          }
        } catch {
          // Ignore corrupted or unverified payload
        }
      }
    }
  }

  public destroy(): void {
    this.destroyed = true;
    this.unsubSignals?.();
    this.unsubSignals = null;
    if (this.dc) {
      this.dc.onopen = null;
      this.dc.onclose = null;
      this.dc.onmessage = null;
      this.dc.close();
      this.dc = null;
    }
    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.ondatachannel = null;
      this.pc.onconnectionstatechange = null;
      this.pc.close();
      this.pc = null;
    }
    this.incomingBuffers.clear();
  }
}
