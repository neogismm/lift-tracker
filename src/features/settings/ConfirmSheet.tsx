import type { ReactNode } from 'react'
import { Button, Sheet } from '../../components/ui'

export function ConfirmSheet({
  open,
  title,
  children,
  confirmLabel,
  danger = false,
  onConfirm,
  onClose,
  extraAction,
}: {
  open: boolean
  title: string
  children: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
  /** Optional third button rendered above the main actions (e.g. "Export current data first"). */
  extraAction?: ReactNode
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="space-y-4 p-4">
        <div className="space-y-3 text-sm">{children}</div>
        {extraAction}
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="lg"
            variant={danger ? 'danger' : 'primary'}
            onClick={() => {
              onConfirm()
              onClose()
            }}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
