import { useNavigate } from 'react-router'
import { Button, Card } from '../../components/ui'
import { useExercises } from '../../data/hooks'
import type { RoutineDraft } from '../../domain/routineDraft'
import type { Exercise } from '../../domain/types'
import { paths } from '../../paths'
import { exerciseName } from '../today/exerciseName'

const shortName = (byId: Map<string, Exercise>, id: string) => exerciseName(byId, id).replace(/\s*\([^)]*\)/g, '')

/** Routines tab, when there's no routine to train with: the one drafted from logged workouts. */
export function DraftOffer({ draft }: { draft: RoutineDraft }) {
  const navigate = useNavigate()
  const { byId } = useExercises()
  const { days, split, workoutsUsed } = draft
  return (
    <Card className="animate-rise">
      <h2 className="text-lg font-semibold">
        {split !== 'own' ? 'A routine for you' : days.length === 1 ? 'Your workout' : `Your ${days.length}-day split`}
      </h2>
      <p className="mt-0.5 text-sm text-muted">Drafted from your last {workoutsUsed} workouts</p>
      <ul className="mt-3 divide-y divide-border/40 border-t border-border/60">
        {days.map((day, i) => {
          const names = day.exercises.map((e) => shortName(byId, e.exerciseId))
          const more = names.length > 4 ? names.length - 3 : 0
          return (
            <li key={i} className="py-2.5">
              <h3 className="text-sm font-semibold">{day.name}</h3>
              <p className="mt-0.5 text-[0.8125rem] text-muted">
                {more > 0 ? `${names.slice(0, 3).join(', ')} and ${more} more` : names.join(', ')}
              </p>
            </li>
          )
        })}
      </ul>
      <Button variant="primary" size="lg" className="mt-2 w-full" onClick={() => navigate(paths.routine('suggested'))}>
        See routine
      </Button>
    </Card>
  )
}
