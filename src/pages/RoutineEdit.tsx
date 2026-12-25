import { Link, useParams } from 'react-router'
import { EmptyState, Page, PageHeader } from '../components/ui'
import { useRoutines } from '../data/hooks'
import { NewRoutine } from '../features/routines/NewRoutine'
import { RoutineEditor } from '../features/routines/RoutineEditor'
import { SuggestedRoutine } from '../features/routines/SuggestedRoutine'
import { paths } from '../paths'

export default function RoutineEdit() {
  const { id = '' } = useParams()
  const routine = useRoutines().find((r) => r.id === id)

  if (id === 'new') return <NewRoutine />
  if (id === 'suggested') return <SuggestedRoutine />
  if (!routine) {
    return (
      <>
        <PageHeader title="Routine" back />
        <Page>
          <EmptyState title="Routine not found">
            It may have been deleted.{' '}
            <Link to={paths.routines()} className="text-accent underline">
              All routines
            </Link>
          </EmptyState>
        </Page>
      </>
    )
  }
  // Keyed so switching routines re-initialises the editor's local copy.
  return <RoutineEditor key={routine.id} initial={routine} />
}
