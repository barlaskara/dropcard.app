/**
 * Audio and standardized haptic feedback engine for DrawCode recognition and capture events.
 * Uses tactile patterns specified in @drawcode/core ARCHITECTURE.md.
 */

export const HAPTIC_PATTERNS = {
  /** Subtle 40ms tick when the detector acquires 4 corners. */
  LOCK_ACQUIRED: [40],
  /** Micro-click when a Lucky Frame burst snapshot is taken. */
  BURST_CAPTURE: [25],
  /** Double pulse confirming code verification and match. */
  MATCH_SUCCESS: [70, 50, 90],
  /** Two firm pulses indicating an unrecognized drawing. */
  NO_MATCH: [120, 60, 120],
  /** Light pulse when a single registration frame is captured. */
  CAPTURE_FRAME: [45],
  /** Confirmation pulse when registration capture completes. */
  REGISTRATION_COMPLETE: [35, 45, 35],
} as const;

export function playMatchSound() {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12); // A5

    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // AudioContext blocked or not supported
  }
}

export function playCaptureSound() {
  try {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(440, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(659.25, ctx.currentTime + 0.08);

    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.15);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    osc.stop(ctx.currentTime + 0.16);
  } catch {
    // ignore
  }
}

export function triggerHaptic(pattern: number | readonly number[] | number[] = HAPTIC_PATTERNS.MATCH_SUCCESS): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  if (typeof navigator.vibrate !== 'function') {
    return false;
  }
  try {
    const vibratePattern: VibratePattern = Array.isArray(pattern) ? [...pattern] : (pattern as number);
    return navigator.vibrate(vibratePattern);
  } catch {
    return false;
  }
}
