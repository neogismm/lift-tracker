// Mirrors the tokens in src/index.css (SVG attributes can't use Tailwind classes).
export const ACCENT = '#a3e635'
export const MUTED = '#a1a1aa'
export const GRID = '#6b6b75'
export const WARNING = '#fbbf24'

export const axisProps = {
  stroke: MUTED,
  tick: { fontSize: '0.75rem', fill: MUTED },
  tickMargin: 6,
  tickLine: false,
  axisLine: false,
} as const

/** Label on a reference line. */
export const lineLabel = { fill: MUTED, fontSize: '0.75rem' } as const

/** 12,345 → "12k", 950 → "950". */
export function compact(value: number): string {
  if (Math.abs(value) >= 10_000) return `${Math.round(value / 1000)}k`
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return String(Math.round(value))
}
