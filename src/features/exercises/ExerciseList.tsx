import { Fragment, useEffect, useRef, useState, type ReactNode, type TouchEvent as ReactTouchEvent } from 'react'
import { Link } from 'react-router'
import type { Exercise } from '../../domain/types'
import { ExerciseThumb } from './ExerciseThumb'
import { exerciseSubtitle } from './labels'

const PAGE = 60

/** First letter used for section headers ("#" for digits). */
function letterOf(name: string): string {
  const c = name[0]?.toUpperCase() ?? '#'
  return c >= 'A' && c <= 'Z' ? c : '#'
}

export function CustomBadge() {
  return <span className="rounded bg-accent/15 px-1.5 py-0.5 text-xs font-medium text-accent">Custom</span>
}

function RowContent({ exercise }: { exercise: Exercise }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <ExerciseThumb exercise={exercise} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <span className="line-clamp-2 leading-snug">{exercise.name}</span>
          {exercise.isCustom && <CustomBadge />}
        </div>
        <div className="truncate text-xs text-muted">{exerciseSubtitle(exercise)}</div>
      </div>
    </div>
  )
}

/**
 * Long exercise list that renders in pages of 60 (more load as you scroll), so ~900 rows stay fast
 * on a phone. Remount it (key) when the result set changes to start from the top again.
 * Rows either link (`linkTo`) or call `onSelect`; custom rows get an edit button when `onEdit` is set.
 */
export function ExerciseList({
  exercises,
  grouped = false,
  linkTo,
  onSelect,
  onEdit,
  footer,
}: {
  exercises: Exercise[]
  grouped?: boolean
  linkTo?: (e: Exercise) => string
  onSelect?: (e: Exercise) => void
  onEdit?: (e: Exercise) => void
  footer?: ReactNode
}) {
  const [limit, setLimit] = useState(PAGE)
  const sentinel = useRef<HTMLLIElement>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const hasMore = exercises.length > limit

  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasMore || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setLimit((l) => l + PAGE)
    }, { rootMargin: '400px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, limit])

  const visible = exercises.slice(0, limit)
  const rowClass = 'flex min-w-0 flex-1 items-center px-4 py-2.5 text-left transition-colors active:bg-surface-2'

  // A drag scrolls the results and drops the keyboard; a tap must still hit its row, so wait for movement.
  const onTouchStart = (e: ReactTouchEvent<HTMLUListElement>) => {
    const t = e.touches[0]
    touchStart.current = t ? { x: t.clientX, y: t.clientY } : null
  }
  const onTouchMove = (e: ReactTouchEvent<HTMLUListElement>) => {
    const start = touchStart.current
    const t = e.touches[0]
    if (!start || !t) return
    if (Math.abs(t.clientX - start.x) < 8 && Math.abs(t.clientY - start.y) < 8) return
    touchStart.current = null
    const active = document.activeElement
    if (active instanceof HTMLElement && active.matches('[data-exercise-search]')) active.blur()
  }

  return (
    <ul onTouchStart={onTouchStart} onTouchMove={onTouchMove}>
      {visible.map((e, i) => {
        const letter = grouped ? letterOf(e.name) : ''
        const header = grouped && (i === 0 || letterOf(visible[i - 1].name) !== letter)
        return (
          <Fragment key={e.id}>
            {header && (
              <li aria-hidden className="px-4 pb-1 pt-4 text-xs font-semibold text-muted">
                {letter}
              </li>
            )}
            <li
              className="flex min-h-14 items-center border-b border-border/40"
              // Skip off-screen layout/paint work while the long library scrolls (64 px: a one-line name).
              style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 64px' }}
            >
              {linkTo ? (
                <Link to={linkTo(e)} className={rowClass}>
                  <RowContent exercise={e} />
                </Link>
              ) : (
                <button type="button" className={rowClass} onClick={() => onSelect?.(e)}>
                  <RowContent exercise={e} />
                </button>
              )}
              {onEdit && e.isCustom && (
                <button
                  type="button"
                  aria-label={`Edit ${e.name}`}
                  className="mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted transition-colors active:bg-surface-2"
                  onClick={() => onEdit(e)}
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
                  </svg>
                </button>
              )}
            </li>
          </Fragment>
        )
      })}
      {hasMore && (
        <li ref={sentinel} className="p-3">
          <button
            type="button"
            className="h-11 w-full rounded-lg bg-surface-2 text-sm text-muted active:bg-border"
            onClick={() => setLimit((l) => l + PAGE * 4)}
          >
            Show more ({exercises.length - limit})
          </button>
        </li>
      )}
      {footer && <li>{footer}</li>}
    </ul>
  )
}
