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
  const index = Math.max(0, options.findIndex((o) => o.value === value))
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="relative grid shrink-0 rounded-lg bg-surface-2 p-0.5"
      // Equal columns so the pill below can slide by exactly one segment width.
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0.5 left-0.5 rounded-md bg-bg shadow-sm transition-transform duration-200 ease-out"
        style={{ width: `calc((100% - 0.25rem) / ${options.length})`, transform: `translateX(${index * 100}%)` }}
      />
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={`relative h-10 min-w-10 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors duration-200 ${
              active ? 'text-text' : 'text-muted active:text-text'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
