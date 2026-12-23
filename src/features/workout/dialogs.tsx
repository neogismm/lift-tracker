import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Sheet } from '../../components/ui'

export interface DialogAction {
  label: string
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  onClick: () => void
}

export interface DialogSpec {
  title: string
  body?: ReactNode
  actions: DialogAction[]
  cancelLabel?: string
}

/** Confirmation / choice dialog. Every action closes it; "Cancel" is always offered. */
export function ChoiceDialog({ spec, onClose }: { spec: DialogSpec | null; onClose: () => void }) {
  return (
    <Sheet open={spec != null} onClose={onClose} title={spec?.title}>
      {spec && (
        <div className="flex flex-col gap-2 p-4">
          {spec.body && <div className="pb-2 text-sm text-muted">{spec.body}</div>}
          {spec.actions.map((a) => (
            <Button
              key={a.label}
              size="lg"
              variant={a.variant ?? 'secondary'}
              onClick={() => {
                onClose()
                a.onClick()
              }}
            >
              {a.label}
            </Button>
          ))}
          <Button size="lg" variant="ghost" onClick={onClose}>
            {spec.cancelLabel ?? 'Cancel'}
          </Button>
        </div>
      )}
    </Sheet>
  )
}

/** Notes editor. Saves when closed. */
export function NotesSheet({
  open,
  title,
  initial,
  onSave,
  onClose,
}: {
  open: boolean
  title: string
  initial: string | undefined
  onSave: (notes: string | undefined) => void
  onClose: () => void
}) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {open && <NotesBody initial={initial} onSave={onSave} onClose={onClose} />}
    </Sheet>
  )
}

function NotesBody({ initial, onSave, onClose }: { initial: string | undefined; onSave: (n: string | undefined) => void; onClose: () => void }) {
  const [text, setText] = useState(initial ?? '')
  // Save whenever the sheet goes away (Done, ✕, backdrop, Escape).
  const latest = useRef({ text, initial, onSave })
  useEffect(() => {
    latest.current = { text, initial, onSave }
  })
  useEffect(
    () => () => {
      const { text: t, initial: i, onSave: save } = latest.current
      const trimmed = t.trim()
      if (trimmed !== (i ?? '').trim()) save(trimmed || undefined)
    },
    [],
  )
  return (
    <div className="flex flex-col gap-3 p-4">
      <textarea
        autoFocus
        aria-label="Notes"
        rows={5}
        className="w-full resize-none rounded-lg border border-field bg-surface-2 p-3 text-text placeholder:text-muted focus:border-accent focus:outline-none"
        placeholder="Add a note…"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Button variant="primary" size="lg" onClick={onClose}>
        Done
      </Button>
    </div>
  )
}
