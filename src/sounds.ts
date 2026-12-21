// Customizable Retro Messenger Web Audio Synthesizer — zero external audio dependencies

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

export const SOUND_ACTIONS_CATALOG: SoundActionMeta[] = [
  {
    action: 'incomingMessage',
    label: 'Incoming Message',
    description: 'Played when a buddy or room member sends a new message',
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
    label: 'Buddy & Room Actions',
    description: 'Played when adding buddies, creating rooms, or changing status',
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

let audioCtx: AudioContext | null = null;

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

function playToneSequence(
  ctx: AudioContext,
  notes: Array<{ freq: number; endFreq?: number; start: number; dur: number; type?: OscillatorType; gain?: number }>,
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
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0005, peak), now + n.start + Math.min(0.02, n.dur * 0.25));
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

  // Default: classic-buzzer (iconic vibrating Y! buzzer burst)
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

export function playPresetSound(
  action: SoundAction,
  preset: string,
  volume: number
): void {
  if (!preset || preset === 'none' || volume <= 0) return;
  const ctx = getContext();
  if (!ctx) return;

  if (action === 'buzz') {
    playBuzzVariant(ctx, preset, volume);
    return;
  }

  switch (preset) {
    // Incoming Message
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

    // Outgoing Message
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

    // Sign-In Chime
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

    // Buddy & Room Actions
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
