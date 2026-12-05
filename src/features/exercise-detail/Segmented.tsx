/** Small segmented control (radio group). Each segment is ≥ 40px tall for thumbs. */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (v: T) => void
  ariaLabel: string
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex shrink-0 rounded-lg bg-surface-2 p-0.5">
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`h-10 min-w-10 rounded-md px-2.5 text-xs font-medium transition ${
              active ? 'bg-bg text-text shadow-sm' : 'text-muted active:text-text'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
