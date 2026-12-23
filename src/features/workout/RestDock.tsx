import { useEffect } from 'react'
import { ProgressRing } from '../../components/ui'
import { formatDuration } from '../../domain/units'
import { useNow } from '../today/useNow'
import { restRemaining, type RestState } from './rest'

/**
 * Docked rest countdown at the bottom of the logger: never covers a set row (the page reserves
 * space for it). −15 / +15 / Skip; at zero it shows "Rest over" until <RestAlert> clears the rest.
 */
export function RestDock({
  rest,
  onAdjust,
  onStop,
}: {
  rest: RestState
  onAdjust: (deltaSeconds: number) => void
  onStop: () => void
}) {
  const now = useNow(250)
  const remaining = restRemaining(rest, now)
  const over = remaining <= 0

  // Tell the undo toast to sit above the dock.
  useEffect(() => {
    document.documentElement.dataset.restDock = ''
    return () => {
      delete document.documentElement.dataset.restDock
    }
  }, [])

  const seconds = Math.ceil(remaining)
  return (
    <div className="rest-dock pointer-events-none fixed inset-x-0 z-30 px-3">
      <div className="@container mx-auto max-w-2xl">
        <div
          role="timer"
          aria-label={over ? 'Rest over' : `Rest ${formatDuration(seconds)} left`}
          className={`glass glass-surface-2 pointer-events-auto relative flex h-16 animate-rise items-center gap-2 rounded-2xl border pr-2 pl-3 shadow-2xl shadow-black/70 ${
            over ? 'border-accent/60' : 'border-border/80'
          }`}
        >
          <ProgressRing
            value={over ? 1 : remaining / rest.totalSeconds}
            size={40}
            stroke={3.5}
            label="Rest progress"
            className={`@max-[13rem]:hidden ${over ? 'animate-pop' : ''}`}
          />
          <div className="shrink-0 grow leading-tight">
            <div className="text-xs font-semibold tracking-[0.08em] text-muted uppercase">{over ? 'Rest over' : 'Rest'}</div>
            <div className={`text-[1.375rem] font-bold tracking-tight tabular-nums ${over ? 'text-accent' : ''}`}>
              {over ? 'Go' : formatDuration(seconds)}
            </div>
          </div>
          {!over && (
            <>
              <DockButton label="15 seconds less" onClick={() => onAdjust(-15)}>
                −15
              </DockButton>
              <DockButton label="15 seconds more" onClick={() => onAdjust(15)}>
                +15
              </DockButton>
            </>
          )}
          <button
            type="button"
            className="flex h-11 min-w-0 items-center justify-center rounded-xl px-3 text-sm @max-[13rem]:px-1 font-semibold text-muted active:bg-border"
            onClick={onStop}
          >
            {over ? 'Dismiss' : 'Skip'}
          </button>
        </div>
      </div>
    </div>
  )
}

function DockButton({ label, onClick, children }: { label: string; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="flex h-11 w-12 min-w-0 items-center justify-center rounded-xl bg-border/45 text-sm font-semibold tabular-nums active:bg-border"
      onClick={onClick}
    >
      {children}
    </button>
  )
}
