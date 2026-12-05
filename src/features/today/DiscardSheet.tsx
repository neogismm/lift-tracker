import { useState } from 'react'
import { Button, Sheet } from '../../components/ui'
import type { Workout } from '../../domain/types'
import { doneSetCount } from './summary'

/**
 * Confirms discarding the in-progress workout. With `startLabel`, it's the
 * "a workout is already running" dialog: resume it, or discard it and start the new one.
 */
export function DiscardSheet({
  open,
  active,
  startLabel,
  onResume,
  onConfirm,
  onClose,
}: {
  open: boolean
  active: Workout
  startLabel?: string
  onResume: () => void
  onConfirm: () => void
  onClose: () => void
}) {
  const sets = doneSetCount(active)
  // Losing logged sets takes a second tap.
  const [armed, setArmed] = useState(false)
  const needsSecondTap = sets > 0 && !armed
  const close = () => {
    setArmed(false)
    onClose()
  }
  const discardLabel = startLabel ? `Discard & start ${startLabel}` : `Discard ${active.name}`

  return (
    <Sheet open={open} onClose={close} title={startLabel ? 'Workout in progress' : 'Discard workout?'}>
      <div className="flex flex-col gap-3 p-4">
        <p className="text-sm text-muted">
          {startLabel ? (
            <>
              <span className="text-text">{active.name}</span> is still in progress. Resume it, or discard it to start{' '}
              <span className="text-text">{startLabel}</span>.
            </>
          ) : (
            <>
              <span className="text-text">{active.name}</span> will be deleted.
            </>
          )}{' '}
          {sets > 0 ? `${sets} logged ${sets === 1 ? 'set' : 'sets'} will be lost.` : 'No sets logged yet.'}
        </p>
        {startLabel && (
          <Button variant="primary" size="lg" onClick={onResume}>
            Resume {active.name}
          </Button>
        )}
        <Button
          variant="danger"
          size="lg"
          onClick={() => {
            if (needsSecondTap) return setArmed(true)
            setArmed(false)
            onConfirm()
          }}
        >
          {armed ? `Tap again to discard ${sets} ${sets === 1 ? 'set' : 'sets'}` : discardLabel}
        </Button>
        <Button variant="ghost" size="lg" onClick={close}>
          Cancel
        </Button>
      </div>
    </Sheet>
  )
}
