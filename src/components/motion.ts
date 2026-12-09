/** True when the browser can animate and the user hasn't asked for reduced motion (false in tests/jsdom). */
export function canAnimate(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
