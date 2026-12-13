import type { AveragePoint } from './bodyweight'
import { dateKeyToMs } from './bodyweight'

/** Tiny trend line for summary cards: plain SVG (no Recharts), x by date, stroke in `currentColor`. */
export function Sparkline({ points, className = '' }: { points: AveragePoint[]; className?: string }) {
  if (points.length < 2) return null
  const xs = points.map((p) => dateKeyToMs(p.date))
  const ys = points.map((p) => p.averageKg)
  const [x0, x1] = [xs[0], xs[xs.length - 1]]
  const [y0, y1] = [Math.min(...ys), Math.max(...ys)]
  const spanX = x1 - x0 || 1
  const spanY = y1 - y0 || 1
  const coords = points.map((_, i) => `${(((xs[i] - x0) / spanX) * 100).toFixed(2)},${(30 - ((ys[i] - y0) / spanY) * 28).toFixed(2)}`)
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" className={className} aria-hidden>
      <polyline
        points={coords.join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
