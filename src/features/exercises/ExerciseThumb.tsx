import { useState } from 'react'
import type { Exercise } from '../../domain/types'
import { initialsFor } from './initials'

/**
 * 44 px exercise thumbnail. Fixed size so rows never shift while images load, and falls back to
 * initials on a neutral tile when there is no image or the image host can't be reached.
 */
export function ExerciseThumb({ exercise }: { exercise: Exercise }) {
  const src = exercise.images?.[0]
  // Remember which URL failed: a recycled row may later show a different exercise's image.
  const [failedSrc, setFailedSrc] = useState<string>()

  return (
    <span aria-hidden="true" className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-2">
      {src != null && src !== failedSrc ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className="h-full w-full object-cover"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <span className="text-[11px] font-semibold tracking-wide text-muted">{initialsFor(exercise.name)}</span>
      )}
    </span>
  )
}
