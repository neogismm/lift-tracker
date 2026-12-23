// Compact "Suggested next" strip on the live logger. Tapping a card adds the exercise in one tap.
import type { ExerciseSuggestion } from '../../domain/exerciseSuggestions'
import type { Exercise } from '../../domain/types'
import { ExerciseThumb } from '../exercises/ExerciseThumb'

export function SuggestedNext({
  suggestions,
  exercisesById,
  onAdd,
}: {
  suggestions: readonly ExerciseSuggestion[]
  exercisesById: Map<string, Exercise>
  onAdd: (exerciseId: string) => void
}) {
  const items = suggestions.flatMap((s) => {
    const exercise = exercisesById.get(s.exerciseId)
    return exercise ? [{ suggestion: s, exercise }] : []
  })
  if (items.length === 0) return null

  return (
    <section
      aria-label="Suggested exercises"
      className="rounded-xl border border-border/60 bg-surface px-3 py-2.5"
    >
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h2 className="text-xs font-semibold tracking-[0.06em] text-muted uppercase">Suggested next</h2>
        <span className="shrink-0 text-xs text-muted">Tap to add</span>
      </div>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [mask-image:linear-gradient(to_right,black_calc(100%-1.5rem),transparent)] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:[mask-image:none]">
        {items.map(({ suggestion, exercise }) => (
          <button
            key={exercise.id}
            type="button"
            onClick={() => onAdd(exercise.id)}
            className="flex min-h-14 w-[calc(100%-2rem)] shrink-0 items-center gap-2.5 rounded-xl border border-border/50 bg-surface-2 px-2.5 py-2 text-left transition-[background-color,transform] duration-150 active:scale-[0.99] active:bg-border sm:w-[296px]"
          >
            <ExerciseThumb exercise={exercise} />
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-[0.8125rem] leading-snug font-semibold tracking-[-0.01em]">{exercise.name}</span>
              <span className="mt-0.5 block truncate text-xs text-muted">{suggestion.reason}</span>
            </span>
            <span
              aria-hidden
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-accent/15 text-base leading-none font-medium text-accent"
            >
              +
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}
