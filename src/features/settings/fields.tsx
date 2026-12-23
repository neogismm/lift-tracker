// Small form building blocks for the settings screen.
import { useState, type InputHTMLAttributes, type ReactNode } from 'react'
import { onRadioKeyDown, radioTabIndex } from '../../components/radioKeys'
import { Card } from '../../components/ui'
import { formatNumber } from '../../domain/units'

export function Section({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="px-1 text-xs font-semibold tracking-wide text-muted uppercase">{title}</h2>
      <Card className="space-y-4">{children}</Card>
      {footer && <div className="px-1 text-xs text-muted">{footer}</div>}
    </section>
  )
}

/** Label (+ optional hint) on the left, control on the right. */
export function Row({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <div className="min-w-0">
        <div className="text-sm">{label}</div>
        {hint && <div className="text-xs text-muted">{hint}</div>}
      </div>
      <div className="ml-auto flex max-w-full items-center gap-2">{children}</div>
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  label: string
}) {
  const index = Math.max(0, options.findIndex((o) => o.value === value))
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onRadioKeyDown}
      className="relative inline-grid grid-flow-col rounded-lg bg-surface-2 p-1"
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(3.5rem, 1fr))` }}
    >
      {/* Sliding selection pill, one column wide. */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-1 left-1 rounded-md bg-accent transition-transform duration-200 ease-out"
        style={{ width: `calc((100% - 0.5rem) / ${options.length})`, transform: `translateX(${index * 100}%)` }}
      />
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={radioTabIndex(active)}
            onClick={() => onChange(o.value)}
            className={`relative z-10 h-11 rounded-md px-4 text-sm font-medium transition-colors ${
              active ? 'text-accent-ink' : 'text-muted active:bg-border'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/**
 * Number field that keeps the raw text while editing (so "62." can become "62.5") and commits
 * once on blur / Enter. Out-of-range values are clamped; unparsable input reverts.
 */
export function DecimalField({
  value,
  onCommit,
  integer = false,
  min,
  max,
  allowEmpty = false,
  className = '',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'onBlur' | 'onFocus' | 'min' | 'max'> & {
  value: number | undefined
  onCommit: (v: number | undefined) => void
  integer?: boolean
  min?: number
  max?: number
  allowEmpty?: boolean
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const shown = draft ?? (value === undefined ? '' : formatNumber(value))

  function commit() {
    if (draft === null) return
    setDraft(null)
    const raw = draft.replace(',', '.').trim()
    if (raw === '') {
      if (allowEmpty && value !== undefined) onCommit(undefined)
      return
    }
    let n = Number(raw)
    if (!Number.isFinite(n)) return
    if (integer) n = Math.round(n)
    if (min !== undefined) n = Math.max(min, n)
    if (max !== undefined) n = Math.min(max, n)
    if (n !== value) onCommit(n)
  }

  return (
    <input
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      autoComplete="off"
      enterKeyHint="done"
      value={shown}
      onFocus={(e) => {
        setDraft(shown)
        e.currentTarget.select()
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      className={`h-11 w-20 min-w-0 rounded-lg border border-field bg-surface-2 px-2 text-center text-text tabular-nums placeholder:text-muted focus:border-accent focus:outline-none ${className}`}
      {...props}
    />
  )
}
