import { Sheet } from '../../components/ui'

const TARGETS = [1, 2, 3, 4, 5, 6, 7]

/** Pick how many workouts per week keep the streak alive. */
export function WeeklyTargetSheet({
  open,
  target,
  onSelect,
  onClose,
}: {
  open: boolean
  target: number
  onSelect: (target: number) => void
  onClose: () => void
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Weekly target">
      <div className="flex flex-col gap-3 p-4">
        <p className="text-sm text-muted">
          Workouts per week to keep your streak going. Pick something you can hit most weeks.
        </p>
        <div className="grid grid-cols-4 gap-2" role="group" aria-label="Workouts per week">
          {TARGETS.map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`${n} ${n === 1 ? 'workout' : 'workouts'} per week`}
              aria-pressed={n === target}
              onClick={() => onSelect(n)}
              className={`flex h-12 items-center justify-center rounded-lg text-lg font-semibold tabular-nums transition-colors ${
                n === target ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-text active:bg-border'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">A week runs Monday to Sunday. The current week counts once you reach the target.</p>
      </div>
    </Sheet>
  )
}
