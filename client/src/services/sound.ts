const SOUND_MUTE_KEY = 'pokergame_sound_muted_v1';

let audioCtx: AudioContext | null = null;
let mutedState = loadMuted();

function loadMuted(): boolean {
  try {
    return localStorage.getItem(SOUND_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function isSoundMuted(): boolean {
  return mutedState;
}

export function setSoundMuted(muted: boolean): void {
  mutedState = muted;
  try {
    localStorage.setItem(SOUND_MUTE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage errors
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function unlockAudio(): void {
  getAudioContext();
}

function vibrate(pattern: number | number[]): void {
  if (mutedState) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported vibration API
  }
}

function playTone(
  freq: number,
  durationSec: number,
  options: {
    type?: OscillatorType;
    gain?: number;
    delaySec?: number;
    endFreq?: number;
  } = {}
): void {
  if (mutedState) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime + (options.delaySec ?? 0);
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();
  osc.type = options.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, now);
  if (options.endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(20, options.endFreq),
      now + durationSec
    );
  }

  const peak = options.gain ?? 0.12;
  gainNode.gain.setValueAtTime(0.0001, now);
  gainNode.gain.linearRampToValueAtTime(peak, now + 0.01);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gainNode);
  gainNode.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/** Crisp two-note chime + light haptic when it becomes your turn */
export function playTurnChime(): void {
  playTone(587.33, 0.11, { type: 'triangle', gain: 0.13 });
  playTone(880, 0.16, { type: 'triangle', gain: 0.14, delaySec: 0.09 });
  vibrate(35);
}

/** Soft high-pitched card flick when dealing or revealing community cards */
export function playCardDeal(): void {
  playTone(720, 0.055, { type: 'sine', gain: 0.05, endFreq: 260 });
}

/** Ceramic poker chip clink on call / bet / raise */
export function playChipClick(): void {
  playTone(2350, 0.05, { type: 'triangle', gain: 0.08, endFreq: 1900 });
  playTone(3100, 0.045, {
    type: 'sine',
    gain: 0.06,
    delaySec: 0.04,
    endFreq: 2600
  });
}

/** Subtle double wooden table knock on check */
export function playCheckTap(): void {
  playTone(190, 0.055, { type: 'sine', gain: 0.11, endFreq: 95 });
  playTone(175, 0.055, {
    type: 'sine',
    gain: 0.09,
    delaySec: 0.085,
    endFreq: 90
  });
}

/** Soft low swoosh on fold */
export function playFoldSound(): void {
  playTone(300, 0.1, { type: 'sine', gain: 0.06, endFreq: 130 });
}

/** Dramatic alert chord + double vibration on All-in */
export function playAllInAlert(): void {
  playTone(330, 0.16, { type: 'sawtooth', gain: 0.07 });
  playTone(440, 0.18, { type: 'triangle', gain: 0.1, delaySec: 0.07 });
  playTone(659.25, 0.25, { type: 'triangle', gain: 0.12, delaySec: 0.14 });
  vibrate([40, 35, 75]);
}

/** Warm ascending triad when winning a pot */
export function playWinFanfare(): void {
  playTone(523.25, 0.12, { type: 'triangle', gain: 0.11 });
  playTone(659.25, 0.12, { type: 'triangle', gain: 0.11, delaySec: 0.09 });
  playTone(783.99, 0.14, { type: 'triangle', gain: 0.12, delaySec: 0.18 });
  playTone(1046.5, 0.26, { type: 'triangle', gain: 0.13, delaySec: 0.27 });
  vibrate([25, 30, 45]);
}
