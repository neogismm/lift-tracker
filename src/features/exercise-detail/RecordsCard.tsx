import { useMemo } from 'react'
import { Link } from 'react-router'
import { Card } from '../../components/ui'
import type { PersonalRecord } from '../../domain/analytics'
import type { ExerciseKind, Unit, Workout, WorkoutSet } from '../../domain/types'
import { paths } from '../../paths'
import { formatRecordValue, formatShortDate, recordLabel } from '../history/format'
import { TrophyIcon } from '../history/HistoryRow'

export function RecordsCard({
  records,
  workouts,
  unit,
  kind,
}: {
  records: PersonalRecord[]
  workouts: Workout[]
  unit: Unit
  kind: ExerciseKind
}) {
  const setsById = useMemo(() => {
    const ids = new Set(records.map((r) => r.setId).filter(Boolean))
    const m = new Map<string, WorkoutSet>()
    if (ids.size === 0) return m
    for (const w of workouts) for (const e of w.exercises) for (const s of e.sets) if (ids.has(s.id)) m.set(s.id, s)
    return m
  }, [records, workouts])

  return (
    <Card>
      <h2 className="mb-3 flex items-center gap-2 font-semibold">
        <span className="text-accent">
          <TrophyIcon size={16} />
        </span>
        Records
      </h2>
      {records.length === 0 ? (
        <p className="text-sm text-muted">Records appear after your first finished session.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-2">
          {records.map((r, i) => (
            // An odd last record spans both columns instead of leaving an empty cell.
            <li key={r.kind} className={i === records.length - 1 && records.length % 2 === 1 ? 'col-span-2' : ''}>
              <Link
                to={paths.workout(r.workoutId)}
                className="flex h-full min-h-16 flex-col justify-center rounded-lg bg-surface-2/60 px-3 py-2 active:bg-surface-2"
              >
                <span className="text-[11px] text-muted">{recordLabel(r, kind)}</span>
                <span className="font-semibold tabular-nums leading-snug">
                  {formatRecordValue(r, unit, r.setId ? setsById.get(r.setId) : undefined, kind)}
                </span>
                <span className="text-[11px] text-muted">{formatShortDate(r.date)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
