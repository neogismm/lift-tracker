import { onRadioKeyDown, radioTabIndex } from '../../components/radioKeys'
import { PROGRESS_RANGES, type ProgressRange } from '../../domain/analytics'

/** 4W / 12W / 6M / 1Y range switch. Segments are 44 px tall for thumbs. */
export function RangePicker({ value, onChange }: { value: ProgressRange; onChange: (v: ProgressRange) => void }) {
  return (
    <div role="radiogroup" aria-label="Progress range" onKeyDown={onRadioKeyDown} className="grid grid-cols-4 gap-1 rounded-lg bg-surface-2 p-1">
      {PROGRESS_RANGES.map((r) => {
        const active = r.value === value
        return (
          <button
            key={r.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={radioTabIndex(active)}
            onClick={() => onChange(r.value)}
            className={`h-11 rounded-md text-sm font-medium transition-colors duration-200 ${
              active ? 'bg-bg text-text shadow-sm' : 'text-muted active:bg-surface active:text-text'
            }`}
          >
            {r.label}
          </button>
        )
      })}
    </div>
  )
}
