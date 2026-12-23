// Small UI pieces used only by the routine screens.
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import { Button, Sheet } from '../../components/ui'

const ICON_PATHS = {
  up: 'M18 15l-6-6-6 6',
  down: 'M6 9l6 6 6-6',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  more: 'M12 6h.01M12 12h.01M12 18h.01',
  drag: 'M8 6h.01M8 12h.01M8 18h.01M16 6h.01M16 12h.01M16 18h.01',
}

export function Icon({ name, size = 20, className = '' }: { name: keyof typeof ICON_PATHS; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  )
}

/** Drags its row. For pointers only: with a keyboard or screen reader, use the Move buttons. */
export function DragHandle({ onDragStart }: { onDragStart: (event: ReactPointerEvent<HTMLElement>) => void }) {
  return (
    <span
      aria-hidden
      title="Drag to reorder"
      onPointerDown={onDragStart}
      className="flex h-11 w-11 shrink-0 touch-none cursor-grab select-none items-center justify-center rounded-lg text-muted active:bg-surface-2"
    >
      <Icon name="drag" size={18} />
    </span>
  )
}

/** Square 44px icon button. */
export function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  danger?: boolean
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg active:bg-surface-2 disabled:opacity-30 ${danger ? 'text-danger' : 'text-muted'}`}
    >
      {children}
    </button>
  )
}

/** − value + control for small integers. */
export function Stepper({
  value,
  onChange,
  min = 1,
  max = 99,
  label,
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  label: string
}) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <button
        type="button"
        aria-label={`Decrease ${label.toLowerCase()}`}
        className="flex h-11 w-11 items-center justify-center rounded-lg bg-surface-2 active:bg-border disabled:opacity-30"
        disabled={value <= min}
        onClick={() => onChange(Math.max(min, value - 1))}
      >
        <Icon name="minus" />
      </button>
      <span className="w-8 text-center text-base font-semibold tabular-nums" aria-live="polite">
        {value}
      </span>
      <button
        type="button"
        aria-label={`Increase ${label.toLowerCase()}`}
        className="flex h-11 w-11 items-center justify-center rounded-lg bg-surface-2 active:bg-border disabled:opacity-30"
        disabled={value >= max}
        onClick={() => onChange(Math.min(max, value + 1))}
      >
        <Icon name="plus" />
      </button>
    </div>
  )
}

/** Confirmation for destructive actions. */
export function ConfirmSheet({
  open,
  title,
  message,
  confirmLabel = 'Delete',
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  message?: ReactNode
  confirmLabel?: string
  onConfirm: () => void
  onClose: () => void
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="flex flex-col gap-4 p-4">
        {message && <div className="text-sm text-muted">{message}</div>}
        <div className="grid grid-cols-2 gap-2">
          <Button size="lg" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="lg"
            variant="danger"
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

export function Badge({ children, tone = 'accent' }: { children: ReactNode; tone?: 'accent' | 'muted' }) {
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-semibold uppercase tracking-wide ${
        tone === 'accent' ? 'bg-accent/15 text-accent' : 'bg-surface-2 text-muted'
      }`}
    >
      {children}
    </span>
  )
}
