// Retro messenger Web Audio synthesizer — zero external audio dependencies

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

export function playMessageChime(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [659.25, 880]; // E5 -> A5 bright warm chime
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + i * 0.085);
    gain.gain.setValueAtTime(0.001, now + i * 0.085);
    gain.gain.exponentialRampToValueAtTime(0.11, now + i * 0.085 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.085 + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.085);
    osc.stop(now + i * 0.085 + 0.24);
  });
}

export function playSignInChime(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + i * 0.075);
    gain.gain.setValueAtTime(0.001, now + i * 0.075);
    gain.gain.exponentialRampToValueAtTime(0.1, now + i * 0.075 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.075 + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + i * 0.075);
    osc.stop(now + i * 0.075 + 0.3);
  });
}

export function playBuzzSound(enabled: boolean): void {
  if (!enabled) return;
  const ctx = getContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  // Classic vibrating buzzer burst (two rapid pulses)
  [0, 0.22].forEach((offset) => {
    const osc = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(165, now + offset);

    lfo.type = 'square';
    lfo.frequency.setValueAtTime(32, now + offset);
    lfoGain.gain.setValueAtTime(28, now + offset);

    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    gain.gain.setValueAtTime(0.001, now + offset);
    gain.gain.linearRampToValueAtTime(0.11, now + offset + 0.02);
    gain.gain.setValueAtTime(0.1, now + offset + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.19);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + offset);
    lfo.start(now + offset);
    osc.stop(now + offset + 0.2);
    lfo.stop(now + offset + 0.2);
  });
}
