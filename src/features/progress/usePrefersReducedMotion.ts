import { useEffect, useState } from 'react'

/** True when the user asked the OS for reduced motion (Recharts animates in JS, so CSS alone can't stop it). */
export function usePrefersReducedMotion(): boolean {
  const query = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  const [reduced, setReduced] = useState(() => query && window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    if (!query) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])

  return reduced
}
