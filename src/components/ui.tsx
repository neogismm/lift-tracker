// Shared UI primitives. Keep this small; feature-specific components live with their feature.
import { useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from 'react'
import { useNavigate } from 'react-router'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const variantClass: Record<Variant, string> = {
  primary: 'bg-accent text-accent-ink font-semibold active:opacity-80',
  secondary: 'bg-surface-2 text-text active:bg-border',
  ghost: 'bg-transparent text-text active:bg-surface-2',
  danger: 'bg-danger/15 text-danger active:bg-danger/25',
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const sizeClass = size === 'sm' ? 'h-8 px-3 text-sm' : size === 'lg' ? 'h-12 px-5 text-base' : 'h-10 px-4 text-sm'
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-lg transition disabled:opacity-40 ${sizeClass} ${variantClass[variant]} ${className}`}
      {...props}
    />
  )
}

export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-xl border border-border/60 bg-surface p-4 ${className}`}>{children}</div>
}

export function PageHeader({ title, back, actions }: { title: ReactNode; back?: boolean; actions?: ReactNode }) {
  const navigate = useNavigate()
  return (
    <header className="pt-safe sticky top-0 z-10 border-b border-border/60 bg-bg/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-2xl items-center gap-2 px-4">
        {back && (
          <button aria-label="Back" className="-ml-2 rounded-lg p-2 text-muted active:bg-surface-2" onClick={() => navigate(-1)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
        )}
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
        {actions}
      </div>
    </header>
  )
}

export function Page({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <main className={`mx-auto max-w-2xl px-4 py-4 ${className}`}>{children}</main>
}

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`h-10 w-full rounded-lg border border-border bg-surface-2 px-3 text-text placeholder:text-muted focus:border-accent focus:outline-none ${className}`}
      {...props}
    />
  )
}

/**
 * Numeric input that emits numbers (or undefined when empty).
 * Uses inputMode=decimal so phones show a number pad.
 */
export function NumberInput({
  value,
  onValueChange,
  className = '',
  onBlur,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
  value: number | undefined
  onValueChange: (v: number | undefined) => void
}) {
  // Keep the typed text so partial input like "62." or "-" survives re-renders; fall back to
  // `value` whenever it changes from outside (the text no longer parses to it).
  const [text, setText] = useState<string | null>(null)
  const parsed = text === null ? undefined : parseNumberText(text)
  const shown = text !== null && (Number.isNaN(parsed) || parsed === value) ? text : (value ?? '')
  return (
    <input
      type="text"
      inputMode="decimal"
      className={`h-10 w-full rounded-lg border border-border bg-surface-2 px-2 text-center tabular-nums text-text placeholder:text-muted focus:border-accent focus:outline-none ${className}`}
      value={shown}
      onChange={(e) => {
        const raw = e.target.value.replace(',', '.')
        setText(raw)
        const n = parseNumberText(raw)
        if (!Number.isNaN(n)) onValueChange(n)
      }}
      onBlur={(e) => {
        setText(null)
        onBlur?.(e)
      }}
      {...props}
    />
  )
}

/** '' → undefined, invalid → NaN. */
function parseNumberText(raw: string): number | undefined {
  const t = raw.trim()
  return t === '' ? undefined : Number(t)
}

/** Bottom sheet on phones, centered dialog on wide screens. */
export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean
  onClose: () => void
  title?: ReactNode
  children: ReactNode
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="pb-safe flex max-h-[90dvh] w-full max-w-lg flex-col rounded-t-2xl border border-border bg-surface sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-3">
          <div className="font-semibold">{title}</div>
          <button aria-label="Close" className="rounded-lg p-1 text-muted active:bg-surface-2" onClick={onClose}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </div>
    </div>
  )
}

export function Spinner() {
  return (
    <div className="flex justify-center p-8">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-accent" />
    </div>
  )
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <div className="font-medium">{title}</div>
      {children && <div className="text-sm text-muted">{children}</div>}
    </div>
  )
}

/** Placeholder used by page stubs until their ticket lands. */
export function TodoPage({ title, ticket }: { title: string; ticket: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Page>
        <EmptyState title="Not built yet">Owned by ticket {ticket}.</EmptyState>
      </Page>
    </>
  )
}
