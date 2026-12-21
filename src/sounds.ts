// Customizable Retro Messenger Web Audio Synthesizer + IndexedDB Custom MP3 Sound Library

export type SoundAction =
  | 'incomingMessage'
  | 'outgoingMessage'
  | 'buzz'
  | 'signIn'
  | 'buddyAction';

export interface SoundPresetOption {
  id: string;
  label: string;
}

export interface SoundActionMeta {
  action: SoundAction;
  label: string;
  description: string;
  presets: SoundPresetOption[];
}

export interface CustomMp3Sound {
  id: string; // prefixed with "mp3:"
  name: string;
  sizeBytes: number;
  createdAt: number;
}

interface StoredMp3Record extends CustomMp3Sound {
  data: ArrayBuffer;
  mimeType: string;
}

export const MAX_MP3_BYTES = 5 * 1024 * 1024; // 5 MiB per custom notification MP3

export const SOUND_ACTIONS_CATALOG: SoundActionMeta[] = [
  {
    action: 'incomingMessage',
    label: 'Incoming Message',
    description: 'Played when a friend or room member sends a new message',
    presets: [
      { id: 'classic-marimba', label: 'Classic Y! Chime' },
      { id: 'retro-bloop', label: 'Retro Bloop' },
      { id: 'crystal-ping', label: 'Crystal Ping' },
      { id: 'soft-pop', label: 'Soft Pop' },
      { id: 'none', label: 'Silent' },
    ],
  },
  {
    action: 'outgoingMessage',
    label: 'Send Message',
    description: 'Subtle tactile feedback when your message sends',
    presets: [
      { id: 'bubble-pop', label: 'Bubble Pop' },
      { id: 'soft-whoosh', label: 'Soft Whoosh' },
      { id: 'crisp-click', label: 'Crisp Click' },
      { id: 'none', label: 'Silent' },
    ],
  },
  {
    action: 'buzz',
    label: 'BUZZ!! Alert',
    description: 'Iconic attention buzzer paired with screen shake',
    presets: [
      { id: 'classic-buzzer', label: 'Classic Y! Buzzer' },
      { id: 'retro-alarm', label: 'Retro Dual-Tone' },
      { id: 'arcade-zap', label: 'Arcade Zap' },
      { id: 'double-pulse', label: 'Gentle Double Pulse' },
      { id: 'none', label: 'Silent' },
    ],
  },
  {
    action: 'signIn',
    label: 'Sign-In Chime',
    description: 'Played when signing in to YaPoo! Messenger',
    presets: [
      { id: 'door-chime', label: 'Classic Door Chime' },
      { id: 'warm-chord', label: 'Warm Synth Chord' },
      { id: 'retro-fanfare', label: '8-Bit Fanfare' },
      { id: 'none', label: 'Silent' },
    ],
  },
  {
    action: 'buddyAction',
    label: 'Friend & Room Actions',
    description: 'Played for friend requests, accepted friendships, and status changes',
    presets: [
      { id: 'sparkle-pop', label: 'Sparkle Pop' },
      { id: 'soft-ding', label: 'Soft Ding' },
      { id: 'retro-blip', label: 'Retro Blip' },
      { id: 'none', label: 'Silent' },
    ],
  },
];

export interface SoundSettings {
  enabled: boolean;
  volume: number; // 0.0 to 1.0
  presets: Record<SoundAction, string>;
}

export const DEFAULT_SOUND_SETTINGS: SoundSettings = {
  enabled: true,
  volume: 0.75,
  presets: {
    incomingMessage: 'classic-marimba',
    outgoingMessage: 'bubble-pop',
    buzz: 'classic-buzzer',
    signIn: 'door-chime',
    buddyAction: 'sparkle-pop',
  },
};

const SOUND_STORAGE_KEY = 'yapoo_sound_settings_v1';
const IDB_NAME = 'yapoo_custom_sounds_v1';
const IDB_STORE = 'mp3_sounds';

export function loadSoundSettings(): SoundSettings {
  try {
    const raw = localStorage.getItem(SOUND_STORAGE_KEY);
    if (!raw) return DEFAULT_SOUND_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SoundSettings>;
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : true,
      volume:
        typeof parsed.volume === 'number' && parsed.volume >= 0 && parsed.volume <= 1
          ? parsed.volume
          : DEFAULT_SOUND_SETTINGS.volume,
      presets: {
        ...DEFAULT_SOUND_SETTINGS.presets,
        ...(parsed.presets || {}),
      },
    };
  } catch {
    return DEFAULT_SOUND_SETTINGS;
  }
}

export function saveSoundSettings(settings: SoundSettings): void {
  try {
    localStorage.setItem(SOUND_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors
  }
}

// IndexedDB helpers for user-uploaded custom MP3 files
function openSoundsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser.'));
      return;
    }
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open sound storage.'));
  });
}

export async function listCustomMp3Sounds(): Promise<CustomMp3Sound[]> {
  try {
    const db = await openSoundsDb();
    return await new Promise<CustomMp3Sound[]>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const req = store.getAll();
      req.onsuccess = () => {
        const records = (req.result as StoredMp3Record[]) || [];
        resolve(
          records
            .map(({ id, name, sizeBytes, createdAt }) => ({ id, name, sizeBytes, createdAt }))
            .sort((a, b) => b.createdAt - a.createdAt)
        );
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function saveCustomMp3File(file: File): Promise<CustomMp3Sound> {
  const lower = file.name.toLowerCase();
  const isMp3Mime =
    file.type === 'audio/mpeg' ||
    file.type === 'audio/mp3' ||
    file.type === 'audio/x-mpeg' ||
    file.type === '';
  if (!lower.endsWith('.mp3') && !isMp3Mime) {
    throw new Error('Please upload a valid MP3 audio file (.mp3).');
  }
  if (file.size === 0) {
    throw new Error('The selected MP3 file is empty.');
  }
  if (file.size > MAX_MP3_BYTES) {
    throw new Error('MP3 file must be 5 MB or smaller.');
  }

  const buffer = await file.arrayBuffer();

  // Verify the browser can decode the MP3 cleanly before storing
  const ctx = getContext();
  if (ctx) {
    try {
      await ctx.decodeAudioData(buffer.slice(0));
    } catch {
      throw new Error('Could not decode this file as valid MP3 audio.');
    }
  }

  const cleanName = file.name.replace(/\.mp3$/i, '').trim().slice(0, 48) || 'Custom Sound';
  const id = `mp3:${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const record: StoredMp3Record = {
    id,
    name: cleanName,
    sizeBytes: file.size,
    createdAt: Date.now(),
    mimeType: 'audio/mpeg',
    data: buffer,
  };

  const db = await openSoundsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save MP3 sound.'));
  });

  return {
    id: record.id,
    name: record.name,
    sizeBytes: record.sizeBytes,
    createdAt: record.createdAt,
  };
}

export async function deleteCustomMp3Sound(id: string): Promise<void> {
  const db = await openSoundsDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to delete MP3 sound.'));
  });
  decodedMp3Cache.delete(id);
}

async function getStoredMp3Record(id: string): Promise<StoredMp3Record | null> {
  try {
    const db = await openSoundsDb();
    return await new Promise<StoredMp3Record | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(id);
      req.onsuccess = () => resolve((req.result as StoredMp3Record) || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

let audioCtx: AudioContext | null = null;
const decodedMp3Cache = new Map<string, AudioBuffer>();
let activeMp3Source: AudioBufferSourceNode | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return null;
  if (!audioCtx) {
    audioCtx = new AudioCtor();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

async function playCustomMp3(id: string, volume: number): Promise<void> {
  const ctx = getContext();
  if (!ctx || volume <= 0) return;

  let audioBuffer = decodedMp3Cache.get(id) || null;
  if (!audioBuffer) {
    const record = await getStoredMp3Record(id);
    if (!record) return;
    try {
      audioBuffer = await ctx.decodeAudioData(record.data.slice(0));
      decodedMp3Cache.set(id, audioBuffer);
    } catch {
      return;
    }
  }

  try {
    activeMp3Source?.stop();
  } catch {
    // ignore
  }

  const source = ctx.createBufferSource();
  const gain = ctx.createGain();
  source.buffer = audioBuffer;
  gain.gain.setValueAtTime(Math.max(0.01, Math.min(1, volume)), ctx.currentTime);
  source.connect(gain);
  gain.connect(ctx.destination);
  activeMp3Source = source;
  source.onended = () => {
    if (activeMp3Source === source) activeMp3Source = null;
  };
  source.start(0);
}

function playToneSequence(
  ctx: AudioContext,
  notes: Array<{
    freq: number;
    endFreq?: number;
    start: number;
    dur: number;
    type?: OscillatorType;
    gain?: number;
  }>,
  volume: number
): void {
  const now = ctx.currentTime;
  const master = Math.max(0.01, Math.min(1, volume));
  for (const n of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = n.type || 'sine';
    osc.frequency.setValueAtTime(n.freq, now + n.start);
    if (n.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(n.endFreq, now + n.start + n.dur);
    }
    const peak = (n.gain ?? 0.14) * master;
    gain.gain.setValueAtTime(0.0001, now + n.start);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0005, peak),
      now + n.start + Math.min(0.02, n.dur * 0.25)
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + n.start);
    osc.stop(now + n.start + n.dur + 0.02);
  }
}

function playBuzzVariant(ctx: AudioContext, preset: string, volume: number): void {
  const now = ctx.currentTime;
  const master = Math.max(0.01, Math.min(1, volume));

  if (preset === 'retro-alarm') {
    playToneSequence(
      ctx,
      [
        { freq: 520, start: 0, dur: 0.11, type: 'square', gain: 0.11 },
        { freq: 390, start: 0.11, dur: 0.11, type: 'square', gain: 0.11 },
        { freq: 520, start: 0.24, dur: 0.11, type: 'square', gain: 0.11 },
        { freq: 390, start: 0.35, dur: 0.12, type: 'square', gain: 0.11 },
      ],
      master
    );
    return;
  }

  if (preset === 'arcade-zap') {
    playToneSequence(
      ctx,
      [
        { freq: 780, endFreq: 160, start: 0, dur: 0.16, type: 'sawtooth', gain: 0.12 },
        { freq: 880, endFreq: 140, start: 0.19, dur: 0.19, type: 'sawtooth', gain: 0.13 },
      ],
      master
    );
    return;
  }

  if (preset === 'double-pulse') {
    playToneSequence(
      ctx,
      [
        { freq: 240, endFreq: 210, start: 0, dur: 0.16, type: 'triangle', gain: 0.18 },
        { freq: 260, endFreq: 210, start: 0.2, dur: 0.18, type: 'triangle', gain: 0.18 },
      ],
      master
    );
    return;
  }

  [0, 0.22].forEach((offset) => {
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now + offset);

    lfo.type = 'square';
    lfo.frequency.setValueAtTime(34, now + offset);
    lfoGain.gain.setValueAtTime(30, now + offset);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const peak = 0.14 * master;
    gain.gain.setValueAtTime(0.0001, now + offset);
    gain.gain.linearRampToValueAtTime(peak, now + offset + 0.018);
    gain.gain.setValueAtTime(peak * 0.9, now + offset + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.2);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + offset);
    lfo.start(now + offset);
    osc.stop(now + offset + 0.21);
    lfo.stop(now + offset + 0.21);
  });
}

export function playPresetSound(action: SoundAction, preset: string, volume: number): void {
  if (!preset || preset === 'none' || volume <= 0) return;

  if (preset.startsWith('mp3:')) {
    playCustomMp3(preset, volume).catch(() => {});
    return;
  }

  const ctx = getContext();
  if (!ctx) return;

  if (action === 'buzz') {
    playBuzzVariant(ctx, preset, volume);
    return;
  }

  switch (preset) {
    case 'classic-marimba':
      playToneSequence(
        ctx,
        [
          { freq: 659.25, start: 0, dur: 0.18, type: 'sine', gain: 0.15 },
          { freq: 880, start: 0.085, dur: 0.24, type: 'sine', gain: 0.16 },
        ],
        volume
      );
      break;
    case 'retro-bloop':
      playToneSequence(
        ctx,
        [
          { freq: 380, endFreq: 760, start: 0, dur: 0.12, type: 'triangle', gain: 0.16 },
          { freq: 620, endFreq: 980, start: 0.09, dur: 0.14, type: 'triangle', gain: 0.13 },
        ],
        volume
      );
      break;
    case 'crystal-ping':
      playToneSequence(
        ctx,
        [
          { freq: 1174.66, start: 0, dur: 0.3, type: 'sine', gain: 0.13 },
          { freq: 1760, start: 0.04, dur: 0.26, type: 'sine', gain: 0.08 },
        ],
        volume
      );
      break;
    case 'soft-pop':
      playToneSequence(
        ctx,
        [{ freq: 440, endFreq: 690, start: 0, dur: 0.09, type: 'sine', gain: 0.15 }],
        volume
      );
      break;
    case 'bubble-pop':
      playToneSequence(
        ctx,
        [{ freq: 340, endFreq: 620, start: 0, dur: 0.075, type: 'sine', gain: 0.11 }],
        volume
      );
      break;
    case 'soft-whoosh':
      playToneSequence(
        ctx,
        [
          { freq: 260, endFreq: 520, start: 0, dur: 0.09, type: 'triangle', gain: 0.09 },
          { freq: 520, endFreq: 700, start: 0.05, dur: 0.08, type: 'sine', gain: 0.07 },
        ],
        volume
      );
      break;
    case 'crisp-click':
      playToneSequence(
        ctx,
        [{ freq: 920, endFreq: 420, start: 0, dur: 0.045, type: 'square', gain: 0.07 }],
        volume
      );
      break;
    case 'door-chime':
      playToneSequence(
        ctx,
        [
          { freq: 523.25, start: 0, dur: 0.24, type: 'triangle', gain: 0.13 },
          { freq: 659.25, start: 0.08, dur: 0.24, type: 'triangle', gain: 0.13 },
          { freq: 783.99, start: 0.16, dur: 0.26, type: 'triangle', gain: 0.13 },
          { freq: 1046.5, start: 0.24, dur: 0.34, type: 'triangle', gain: 0.14 },
        ],
        volume
      );
      break;
    case 'warm-chord':
      playToneSequence(
        ctx,
        [
          { freq: 440, start: 0, dur: 0.45, type: 'sine', gain: 0.1 },
          { freq: 554.37, start: 0.03, dur: 0.42, type: 'sine', gain: 0.1 },
          { freq: 659.25, start: 0.06, dur: 0.4, type: 'sine', gain: 0.1 },
        ],
        volume
      );
      break;
    case 'retro-fanfare':
      playToneSequence(
        ctx,
        [
          { freq: 523.25, start: 0, dur: 0.09, type: 'square', gain: 0.09 },
          { freq: 659.25, start: 0.09, dur: 0.09, type: 'square', gain: 0.09 },
          { freq: 783.99, start: 0.18, dur: 0.09, type: 'square', gain: 0.09 },
          { freq: 1046.5, start: 0.27, dur: 0.24, type: 'square', gain: 0.1 },
        ],
        volume
      );
      break;
    case 'sparkle-pop':
      playToneSequence(
        ctx,
        [
          { freq: 740, start: 0, dur: 0.1, type: 'sine', gain: 0.12 },
          { freq: 987.77, start: 0.07, dur: 0.14, type: 'sine', gain: 0.13 },
          { freq: 1318.5, start: 0.14, dur: 0.18, type: 'sine', gain: 0.11 },
        ],
        volume
      );
      break;
    case 'soft-ding':
      playToneSequence(
        ctx,
        [{ freq: 880, start: 0, dur: 0.28, type: 'sine', gain: 0.13 }],
        volume
      );
      break;
    case 'retro-blip':
      playToneSequence(
        ctx,
        [
          { freq: 480, start: 0, dur: 0.06, type: 'square', gain: 0.08 },
          { freq: 720, start: 0.065, dur: 0.09, type: 'square', gain: 0.08 },
        ],
        volume
      );
      break;
  }
}

export function playActionSound(
  action: SoundAction,
  settings: SoundSettings,
  forcePlay = false
): void {
  if (!forcePlay && !settings.enabled) return;
  const preset = settings.presets[action];
  if (!preset || preset === 'none') return;
  playPresetSound(action, preset, settings.volume);
}
