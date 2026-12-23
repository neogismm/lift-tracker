import { Sheet } from '../../components/ui'
import type { Exercise } from '../../domain/types'
import { CustomExerciseForm } from './CustomExerciseForm'

/**
 * Bottom sheet wrapper around CustomExerciseForm (create when `exercise` is undefined). Saving and deleting
 * close it, unless `onSaved` / `onDeleted` is given: then that decides where to go.
 */
export function CustomExerciseSheet({
  open,
  exercise,
  initialName,
  onClose,
  onSaved,
  onDeleted,
}: {
  open: boolean
  exercise?: Exercise
  initialName?: string
  onClose: () => void
  onSaved?: (exercise: Exercise) => void
  onDeleted?: () => void
}) {
  return (
    <Sheet open={open} onClose={onClose} title={exercise ? 'Edit exercise' : 'New exercise'}>
      <CustomExerciseForm
        key={exercise?.id ?? 'new'}
        exercise={exercise}
        initialName={initialName}
        onCancel={onClose}
        onSaved={onSaved ?? onClose}
        onDeleted={onDeleted ?? onClose}
      />
    </Sheet>
  )
}
