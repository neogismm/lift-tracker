import type { ReactNode } from 'react'

/** Toggle chip (≥ 40px tall for thumbs). */
export function Chip({
  selected,
  onClick,
  children,
  className = '',
}: {
  selected: boolean
  onClick: () => void
  children: ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      // Keep the search keyboard up (and the layout still): tapping a chip shouldn't blur it.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-sm transition-colors duration-200 ${
        selected ? 'border-accent bg-accent text-accent-ink' : 'border-border bg-surface-2 text-text active:bg-border'
      } ${className}`}
    >
      {children}
    </button>
  )
}
