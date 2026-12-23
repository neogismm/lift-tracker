// Small SVG barbell for the plate calculator: one side of the bar, plates scaled by size.
import type { Unit } from '../../domain/types'
import { formatNumber } from '../../domain/units'

const VIEW_W = 320
const VIEW_H = 112
const MID_Y = 56
const BAR_END_X = 94

// Bright tokens, with the label drawn in the page background colour for contrast.
const PLATE_FILLS = ['fill-accent', 'fill-warning', 'fill-success', 'fill-muted'] as const

function plateFill(size: number, sizes: number[]): string {
  const rank = sizes.filter((s) => s > size).length
  return PLATE_FILLS[rank % PLATE_FILLS.length]
}

export function BarbellDiagram({ plates, maxPlate, unit }: { plates: number[]; maxPlate: number; unit: Unit }) {
  const max = maxPlate > 0 ? maxPlate : 1
  const measured = plates.map((plate) => {
    const ratio = Math.min(1, Math.max(0.05, plate / max))
    return { plate, width: 15 + 11 * ratio, height: 26 + 56 * ratio }
  })
  const drawn = measured.map((plate, i) => ({
    ...plate,
    x: BAR_END_X - 12 + measured.slice(0, i).reduce((sum, p) => sum + p.width + 1.5, 0),
  }))
  const sizes = [...new Set(plates)].sort((a, b) => b - a)
  const label =
    plates.length === 0
      ? 'Barbell with no plates on one side'
      : `Barbell with ${plates.map((p) => formatNumber(p)).join(', ')} ${unit} on one side`

  return (
    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} role="img" aria-label={label} className="mx-auto h-auto w-full max-w-sm">
      {/* Bar and sleeve */}
      <rect x="2" y={MID_Y - 5} width={BAR_END_X - 2} height="10" rx="4" className="fill-border" />
      <rect x={BAR_END_X - 4} y={MID_Y - 8} width="14" height="16" rx="2" className="fill-muted" />

      {drawn.map(({ plate, x: px, width, height }, i) => (
        <g key={`${i}-${plate}`}>
          <rect x={px} y={MID_Y - height / 2} width={width} height={height} rx="2.5" className={plateFill(plate, sizes)} />
          <text
            x={px + width / 2}
            y={MID_Y}
            transform={`rotate(-90 ${px + width / 2} ${MID_Y})`}
            textAnchor="middle"
            dominantBaseline="central"
            className="fill-bg text-[12px] font-semibold"
          >
            {formatNumber(plate)}
          </text>
        </g>
      ))}

      {plates.length === 0 && (
        <text x={BAR_END_X + 20} y={MID_Y} dominantBaseline="central" className="fill-muted text-[12px]">
          empty bar
        </text>
      )}
    </svg>
  )
}
