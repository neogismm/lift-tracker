import { useState, type InputHTMLAttributes } from 'react'

/**
 * Number input that keeps the typed text while focused, so partial decimals like "2." or "8,"
 * survive re-renders (the shared NumberInput re-formats on every keystroke and drops the dot).
 * Emits a number, or undefined when empty; unparsable text emits nothing.
 */
export function DraftNumberInput({
  value,
  onValueChange,
  integer,
  className = '',
  onFocus,
  onBlur,
  onKeyDown,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'> & {
  value: number | undefined
  onValueChange: (v: number | undefined) => void
  integer?: boolean
}) {
  const [text, setText] = useState<string | null>(null) // null = not editing → show `value`
  return (
    <input
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      enterKeyHint="done"
      className={`h-10 rounded-lg border bg-surface-2 px-2 text-center tabular-nums text-text placeholder:text-muted focus:outline-none aria-[invalid=true]:border-danger ${
        props['aria-invalid'] ? '' : 'border-border focus:border-accent'
      } ${className}`}
      value={text ?? (value == null ? '' : String(value))}
      onFocus={(e) => {
        setText(value == null ? '' : String(value))
        onFocus?.(e)
      }}
      onBlur={(e) => {
        setText(null)
        onBlur?.(e)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        onKeyDown?.(e)
      }}
      onChange={(e) => {
        const raw = e.target.value.replace(',', '.')
        setText(raw)
        if (raw.trim() === '') return onValueChange(undefined)
        const n = Number(raw)
        if (!Number.isNaN(n)) onValueChange(n)
      }}
      {...props}
    />
  )
}
