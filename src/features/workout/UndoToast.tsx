import { useEffect } from 'react'
import type { UndoNotice } from './useUndoNotice'

const UNDO_MS = 5000

/** Bottom toast with an Undo button (above the safe area). `onDismiss` drops the notice shown. */
export function UndoToast({ notice, onDismiss }: { notice: UndoNotice | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(onDismiss, UNDO_MS)
    return () => clearTimeout(timer)
  }, [notice, onDismiss])

  if (!notice) return null

  return (
    <div className="undo-toast pointer-events-none fixed inset-x-0 z-40 px-4">
      <div
        key={notice.id}
        role="status"
        aria-live="polite"
        className="pointer-events-auto mx-auto flex w-full max-w-2xl animate-rise items-center gap-2 rounded-xl border border-border bg-surface-2 py-1.5 pr-1.5 pl-4 shadow-2xl shadow-black/60"
      >
        <span className="line-clamp-3 min-w-0 flex-1 text-sm">{notice.message}</span>
        <button
          type="button"
          className="flex h-11 shrink-0 items-center justify-center rounded-lg px-[min(0.75rem,12px)] text-sm font-semibold text-accent active:bg-border"
          onClick={() => {
            const restore = notice.restore
            onDismiss()
            restore()
          }}
        >
          Undo
        </button>
        <button
          type="button"
          aria-label="Dismiss"
          className="flex size-[min(2.75rem,44px)] shrink-0 items-center justify-center rounded-lg text-muted active:bg-border"
          onClick={onDismiss}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  )
}
