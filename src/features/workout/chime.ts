// The sound at the end of a rest, made with Web Audio so it plays over music instead of stopping it.

let context: AudioContext | undefined

/**
 * Browsers only allow sound that a tap started, so call this from the tap that starts a rest. The
 * context stays ready until `restChime` when the rest is over.
 */
export function prepareChime() {
  try {
    if (typeof AudioContext === 'undefined') return
    // iPhone: mix with other apps like a notification does (and stay quiet in silent mode).
    const session = (navigator as { audioSession?: { type: string } }).audioSession
    if (session) session.type = 'transient'
    context ??= new AudioContext()
    if (context.state !== 'running') void context.resume().catch(() => {})
  } catch {
    // No sound here: the vibration and the countdown still work.
  }
}

/** Two rising notes. Silent when no tap allowed sound yet (right after a reload). */
export function playChime() {
  if (context?.state !== 'running') return
  const at = context.currentTime + 0.02
  note(context, 880, at)
  note(context, 1318.5, at + 0.18)
}

function note(ctx: AudioContext, frequency: number, at: number) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.value = frequency
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(0.4, at + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.45)
  osc.connect(gain).connect(ctx.destination)
  osc.start(at)
  osc.stop(at + 0.5)
}

/** Lets the audio hardware sleep while no rest is running. */
export function restChime() {
  if (context?.state === 'running') void context.suspend().catch(() => {})
}
