import { useEffect, useRef } from 'react'
import { ProgressRing } from '../../components/ui'
import { formatDuration } from '../../domain/units'
import { useNow } from '../today/useNow'
import { restRemaining, type RestState } from './rest'

/** How long "Rest over" stays up before the dock hides itself. */
const DONE_LINGER_MS = 4000

function buzz() {
  try {
    navigator.vibrate?.([180, 90, 180])
  } catch {
    // not available (iOS) — ignore
  }
}

/**
 * Docked rest countdown at the bottom of the logger: never covers a set row (the page reserves
 * space for it). −15 / +15 / Skip; buzzes at zero, then shows "Rest over" briefly.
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
  const buzzedFor = useRef<number | null>(null)

  // Tell the undo toast to sit above the dock.
  useEffect(() => {
    document.documentElement.dataset.restDock = ''
    return () => {
      delete document.documentElement.dataset.restDock
    }
  }, [])

  useEffect(() => {
    if (!over) return
    // Only buzz when the countdown ran out while open, not for a timer that ended long ago.
    if (buzzedFor.current !== rest.endsAt && Date.now() - rest.endsAt < 2000) buzz()
    buzzedFor.current = rest.endsAt
    const t = setTimeout(onStop, Math.max(0, rest.endsAt + DONE_LINGER_MS - Date.now()))
    return () => clearTimeout(t)
  }, [over, rest.endsAt, onStop])

  const seconds = Math.ceil(remaining)
  return (
    <div className="rest-dock pointer-events-none fixed inset-x-0 z-30 px-3">
      <div
        role="timer"
        aria-label={over ? 'Rest over' : `Rest ${formatDuration(seconds)} left`}
        className={`pointer-events-auto mx-auto flex h-16 w-full max-w-2xl animate-rise items-center gap-2 rounded-2xl border bg-surface-2/95 pr-2 pl-3 shadow-2xl shadow-black/70 backdrop-blur-xl ${
          over ? 'border-accent/60' : 'border-border/80'
        }`}
      >
        <ProgressRing
          value={over ? 1 : remaining / rest.totalSeconds}
          size={40}
          stroke={3.5}
          label="Rest progress"
          trackClassName="text-border/60"
          className={over ? 'animate-pop' : ''}
        />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="text-[10.5px] font-semibold tracking-[0.08em] text-muted uppercase">{over ? 'Rest over' : 'Rest'}</div>
          <div className={`text-[22px] font-bold tracking-tight tabular-nums ${over ? 'text-accent' : ''}`}>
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
          className="flex h-11 shrink-0 items-center rounded-xl px-3 text-sm font-semibold text-muted active:bg-border"
          onClick={onStop}
        >
          {over ? 'Dismiss' : 'Skip'}
        </button>
      </div>
    </div>
  )
}

function DockButton({ label, onClick, children }: { label: string; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="flex h-11 min-w-12 shrink-0 items-center justify-center rounded-xl bg-border/45 px-2.5 text-sm font-semibold tabular-nums active:bg-border"
      onClick={onClick}
    >
      {children}
    </button>
  )
}
