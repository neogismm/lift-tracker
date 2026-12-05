import { useState } from 'react'
import { Button } from '../../components/ui'
import { useExercises, useSettings } from '../../data/hooks'
import type { PersonalRecord } from '../../domain/analytics'
import type { Workout } from '../../domain/types'
import { canvasToPngBlob, downloadPng, renderShareCanvas } from './card'
import { buildShareCardData } from './cardData'
import { shareFileName } from './text'

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError'
}

/**
 * Secondary "Share" action on the workout summary. Renders a PNG and hands it to the Web Share
 * API when files are supported, otherwise downloads it. Cancelling the share sheet does nothing.
 */
export function ShareWorkoutButton({ workout, prs }: { workout: Workout; prs: PersonalRecord[] }) {
  const { unit } = useSettings()
  const { byId } = useExercises()
  const [busy, setBusy] = useState(false)

  async function share() {
    if (busy) return
    setBusy(true)
    try {
      const data = buildShareCardData({ workout, prs, unit, exercisesById: byId })
      const canvas = renderShareCanvas(data)
      const blob = await canvasToPngBlob(canvas)
      const fileName = shareFileName(workout)
      const file = new File([blob], fileName, { type: 'image/png' })
      const canShareFiles =
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        navigator.canShare?.({ files: [file] }) === true

      if (!canShareFiles) {
        downloadPng(blob, fileName)
        return
      }
      try {
        await navigator.share({ files: [file], title: workout.name.trim() || 'Workout' })
      } catch (error) {
        // Cancelling the share sheet is not an error; stay quiet either way.
        if (!isAbortError(error)) console.warn('Sharing the workout card failed', error)
      }
    } catch (error) {
      console.warn('Could not prepare the workout card', error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Button variant="secondary" size="lg" className="w-full" onClick={share} disabled={busy} aria-busy={busy}>
      {busy ? (
        <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-border border-t-accent" />
      ) : (
        <ShareIcon />
      )}
      {busy ? 'Preparing…' : 'Share'}
    </Button>
  )
}

function ShareIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 16V4m0 0L7 9m5-5 5 5" />
      <path d="M5 14v5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5" />
    </svg>
  )
}
