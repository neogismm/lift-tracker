import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Button, Card, EmptyState, Page, PageHeader } from '../components/ui'
import { useExercises, useSettings, useWorkouts } from '../data/hooks'
import { detectAllPRs, prExerciseCount } from '../domain/analytics'
import type { Workout } from '../domain/types'
import { HistoryRow } from '../features/history/HistoryRow'
import { formatMonth } from '../features/history/format'
import { TrainingHeatmap } from '../features/history/TrainingHeatmap'
import { paths } from '../paths'

const PAGE = 50

export default function History() {
  const workouts = useWorkouts()
  const { byId } = useExercises()
  const { unit } = useSettings()
  const [limit, setLimit] = useState(PAGE)

  const finished = useMemo(
    () => workouts.filter((w) => w.endedAt != null).sort((a, b) => b.startedAt - a.startedAt),
    [workouts],
  )
  const prs = useMemo(() => detectAllPRs(workouts, byId), [workouts, byId])
  const groups = useMemo(() => groupByMonth(finished.slice(0, limit)), [finished, limit])

  if (finished.length === 0) {
    return (
      <>
        <PageHeader title="History" />
        <Page>
          <EmptyState title="No workouts yet">
            Finished workouts show up here.{' '}
            <Link to={paths.home()} className="text-accent underline-offset-2 active:underline">
              Start one from Today
            </Link>
            .
          </EmptyState>
        </Page>
      </>
    )
  }

  return (
    <>
      <PageHeader title="History" />
      <Page className="space-y-5">
        <Card>
          <TrainingHeatmap workouts={finished} />
        </Card>

        {groups.map((g) => (
          <section key={g.key}>
            <h2 className="mb-2 flex items-baseline justify-between px-1">
              <span className="text-sm font-semibold">{g.label}</span>
              <span className="text-xs text-muted">
                {g.workouts.length} workout{g.workouts.length === 1 ? '' : 's'}
              </span>
            </h2>
            <ul className="divide-y divide-border/60 overflow-hidden rounded-xl border border-border/60 bg-surface">
              {g.workouts.map((w) => (
                <li key={w.id}>
                  <HistoryRow workout={w} exercisesById={byId} unit={unit} prCount={prExerciseCount(prs.get(w.id) ?? [])} />
                </li>
              ))}
            </ul>
          </section>
        ))}

        {finished.length > limit && (
          <Button className="w-full" onClick={() => setLimit((l) => l + PAGE)}>
            Show more ({finished.length - limit} older)
          </Button>
        )}
      </Page>
    </>
  )
}

function groupByMonth(workouts: Workout[]) {
  const groups: { key: string; label: string; workouts: Workout[] }[] = []
  for (const w of workouts) {
    const d = new Date(w.startedAt)
    const key = `${d.getFullYear()}-${d.getMonth()}`
    const last = groups[groups.length - 1]
    if (last?.key === key) last.workouts.push(w)
    else groups.push({ key, label: formatMonth(w.startedAt), workouts: [w] })
  }
  return groups
}
