import { Sheet } from '../../components/ui'
import type { Exercise } from '../../domain/types'
import { CustomExerciseForm } from './CustomExerciseForm'

/** Bottom sheet wrapper around CustomExerciseForm (create when `exercise` is undefined). */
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
        onSaved={(e) => {
          onSaved?.(e)
          onClose()
        }}
        onDeleted={() => {
          onDeleted?.()
          onClose()
        }}
      />
    </Sheet>
  )
}
