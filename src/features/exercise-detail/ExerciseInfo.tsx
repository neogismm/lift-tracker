import { useEffect, useState } from 'react'
import { Card } from '../../components/ui'
import { getExerciseInstructions } from '../../data/library'
import type { Exercise, ExerciseKind } from '../../domain/types'

const KIND_LABEL: Record<ExerciseKind, string> = {
  weight_reps: 'Weight × reps',
  bodyweight_reps: 'Bodyweight',
  duration: 'Timed hold',
  distance: 'Distance',
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function ExerciseInfo({ exercise }: { exercise: Exercise }) {
  const [open, setOpen] = useState(false)
  /** null = not loaded yet. */
  const [instructions, setInstructions] = useState<string[] | null>(null)
  const images = exercise.images?.slice(0, 2) ?? []
  const [failedImages, setFailedImages] = useState<string[]>([])
  const visibleImages = images.map((src, index) => ({ src, index })).filter(({ src }) => !failedImages.includes(src))

  useEffect(() => {
    if (!open || instructions !== null) return
    let cancelled = false
    getExerciseInstructions(exercise.id)
      .then((r) => !cancelled && setInstructions(r ?? (exercise.isCustom ? exercise.instructions : undefined) ?? []))
      .catch(() => !cancelled && setInstructions([]))
    return () => {
      cancelled = true
    }
  }, [open, instructions, exercise])

  const chips = [
    ...new Set([KIND_LABEL[exercise.kind], cap(exercise.equipment), exercise.perHand ? 'Weight per hand' : '', exercise.isCustom ? 'Custom' : '']),
  ].filter(Boolean)

  return (
    <Card className="space-y-3">
      {/* The page header truncates long names on phones; show the full name here. */}
      {exercise.name.length > 22 && <h2 className="text-lg font-semibold leading-snug sm:hidden">{exercise.name}</h2>}
      <div className="flex flex-wrap gap-1.5">
        {chips.map((c) => (
          <span key={c} className="rounded-full bg-surface-2 px-2.5 py-1 text-xs text-muted">
            {c}
          </span>
        ))}
      </div>

      {(exercise.primaryMuscles.length > 0 || exercise.secondaryMuscles.length > 0) && (
        <p className="text-sm">
          <span className="font-medium">{exercise.primaryMuscles.map(cap).join(', ')}</span>
          {exercise.secondaryMuscles.length > 0 && (
            <span className="text-muted">
              {exercise.primaryMuscles.length > 0 ? ' · ' : ''}
              {exercise.secondaryMuscles.map(cap).join(', ')}
            </span>
          )}
        </p>
      )}

      {visibleImages.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {visibleImages.map(({ src, index }) => (
            <img
              key={src}
              src={src}
              alt={`${exercise.name}, position ${index + 1}`}
              loading="lazy"
              decoding="async"
              className="aspect-[4/3] w-full rounded-lg bg-surface-2 object-cover"
              onError={() => setFailedImages((failed) => (failed.includes(src) ? failed : [...failed, src]))}
            />
          ))}
        </div>
      )}

      <div>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="-mx-1 flex h-10 w-[calc(100%+0.5rem)] items-center justify-between rounded-lg px-1 text-sm font-medium active:bg-surface-2"
        >
          How to do it
          <svg
            className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`}
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        {open && (
          <div className="animate-fade-in">
            {instructions === null ? (
              <p className="py-2 text-sm text-muted">Loading…</p>
            ) : instructions.length === 0 ? (
              <p className="py-2 text-sm text-muted">No instructions for this exercise.</p>
            ) : (
              <ol className="list-decimal space-y-2 py-2 pl-5 text-sm leading-relaxed text-text/90">
                {instructions.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}
