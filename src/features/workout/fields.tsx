import { useState, type InputHTMLAttributes, type Ref } from 'react'

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'ref'> & {
  value: number | undefined
  onValueChange: (v: number | undefined) => void
  /** Stored value → text shown when not editing. */
  format: (v: number) => string
  /** Typed text → stored value; null = incomplete/invalid, keep typing. */
  parse: (text: string) => number | null
  /** Called on blur (commit point for persistence). */
  onCommit?: () => void
  /** Enter (the phone's Done/Next key); defaults to blurring, which commits. */
  onEnter?: () => void
  inputRef?: Ref<HTMLInputElement>
}

/**
 * Number-pad field that keeps the raw text while focused, so "62." or "1:1" can be typed
 * (the shared NumberInput reformats on every keystroke). Emits parsed values as you type.
 */
export function ValueField({ value, onValueChange, format, parse, onCommit, onEnter, inputRef, className = '', onFocus, onBlur, onKeyDown, ...props }: Props) {
  const [text, setText] = useState<string | null>(null)
  const [seen, setSeen] = useState(value)
  // Value changed from outside while editing (−/+ buttons, copy previous) → show it.
  if (value !== seen) {
    setSeen(value)
    if (text !== null && (parse(text) ?? undefined) !== value) setText(value == null ? '' : format(value))
  }

  return (
    <input
      ref={inputRef}
      type="text"
      autoComplete="off"
      className={`min-h-10 w-full min-w-0 rounded-lg border border-border bg-surface-2 px-1 text-center tabular-nums text-text placeholder:text-muted/60 focus:border-accent focus:outline-none disabled:border-transparent disabled:bg-transparent disabled:opacity-100 ${className}`}
      value={text ?? (value == null ? '' : format(value))}
      onFocus={(e) => {
        setText(value == null ? '' : format(value))
        const el = e.currentTarget
        requestAnimationFrame(() => el.select())
        onFocus?.(e)
      }}
      onChange={(e) => {
        const raw = e.target.value
        setText(raw)
        if (raw.trim() === '') return onValueChange(undefined)
        const n = parse(raw)
        if (n !== null) onValueChange(n)
      }}
      onBlur={(e) => {
        setText(null)
        onBlur?.(e)
        onCommit?.()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          if (onEnter) onEnter()
          else e.currentTarget.blur()
        }
        onKeyDown?.(e)
      }}
      {...props}
    />
  )
}
