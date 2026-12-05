// Shared UI primitives. Keep this small; feature-specific components live with their feature.
import {
  memo,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { useNavigate } from 'react-router'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'

const variantClass: Record<Variant, string> = {
  primary: 'btn-primary font-semibold',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
}

/** Pressable button. Primary is the lime action; secondary/ghost are quiet; danger is for deletes. */
export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const sizeClass = size === 'sm' ? 'h-10 px-3 text-[13px]' : size === 'lg' ? 'h-12 px-5 text-base' : 'h-10 px-4 text-sm'
  return (
    <button
      type="button"
      className={`inline-flex shrink-0 select-none items-center justify-center gap-2 rounded-lg font-medium transition-[transform,background-color,color,box-shadow,opacity] duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 disabled:active:scale-100 ${sizeClass} ${variantClass[variant]} ${className}`}
      {...props}
    />
  )
}

/** Surface panel with a hairline top highlight and a soft shadow. */
export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`card ${className}`}>{children}</div>
}

/**
 * Sticky screen header. `large` renders an iOS-style large title under a compact bar that holds the
 * back button and actions (good for top-level screens); the default is one tight row.
 */
export function PageHeader({
  title,
  back,
  actions,
  large = false,
}: {
  title: ReactNode
  back?: boolean
  actions?: ReactNode
  large?: boolean
}) {
  const navigate = useNavigate()
  const backButton = back ? (
    <button
      aria-label="Back"
      className="-ml-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted transition-colors active:bg-surface-2"
      onClick={() => navigate(-1)}
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M15 18l-6-6 6-6" />
      </svg>
    </button>
  ) : null

  return (
    <header className="pt-safe sticky top-0 z-10 border-b border-border/50 bg-bg/85 backdrop-blur-xl">
      {large ? (
        <>
          <div className="mx-auto flex h-11 max-w-2xl items-center gap-2 px-4">
            {backButton}
            <div className="min-w-0 flex-1" />
            {actions}
          </div>
          <div className="mx-auto max-w-2xl px-4 pb-2.5">
            <h1 className="truncate text-[30px] leading-tight font-bold tracking-[-0.03em]">{title}</h1>
          </div>
        </>
      ) : (
        <div className="mx-auto flex h-14 max-w-2xl items-center gap-2 px-4">
          {backButton}
          <h1 className="min-w-0 flex-1 truncate text-[17px] font-semibold tracking-[-0.015em]">{title}</h1>
          {actions}
        </div>
      )}
    </header>
  )
}

/** Page content column: phone-first, max-w-2xl, safe padding. */
export function Page({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <main className={`mx-auto max-w-2xl px-4 py-4 ${className}`}>{children}</main>
}

export function TextInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`h-10 w-full rounded-lg border border-border bg-surface-2 px-3 text-text transition-[border-color,box-shadow] placeholder:text-muted/70 focus:border-accent focus:outline-none ${className}`}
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
      className={`h-10 w-full rounded-lg border border-border bg-surface-2 px-2 text-center tabular-nums text-text transition-[border-color,box-shadow] placeholder:text-muted/70 focus:border-accent focus:outline-none ${className}`}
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

/** True when the browser can animate and the user hasn't asked for reduced motion (false in tests/jsdom). */
function canAnimate(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const SHEET_EXIT_MS = 200
const DRAG_CLOSE_MS = 160
/** Drag distances in px, and velocity in px/ms. */
const DRAG_CLOSE_DISTANCE = 110
const DRAG_CLOSE_HINT = 36
const DRAG_CLOSE_VELOCITY = 0.55

/** Renders its children, but while `frozen` keeps showing the last children it rendered unfrozen. */
const Frozen = memo(
  function Frozen({ children }: { frozen: boolean; children: ReactNode }) {
    return <>{children}</>
  },
  (_prev, next) => next.frozen,
)

/**
 * Bottom sheet on phones, centered dialog on wide screens. Slides in, and out again on close.
 * On touch screens the header (grab handle + title) can be swiped down to dismiss; the sheet body
 * keeps its own scrolling. Escape and the backdrop also close it.
 */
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
  // While closing, keep showing what was on screen when it was last open (the caller may already have
  // cleared the content, e.g. `{spec && …}`) via <Frozen>, then unmount after the exit animation.
  const [closing, setClosing] = useState(false)
  const [wasOpen, setWasOpen] = useState(open)
  if (open !== wasOpen) {
    setWasOpen(open)
    setClosing(!open && canAnimate())
  }

  const panelRef = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const drag = useRef<{ id: number; startY: number; startTime: number; dy: number } | null>(null)
  const titleId = useId()

  useEffect(() => {
    if (!closing) return
    const t = setTimeout(() => setClosing(false), SHEET_EXIT_MS)
    return () => clearTimeout(t)
  }, [closing])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  // A drag that springs back must not leave a transform behind for the next open.
  useEffect(() => {
    if (!open) return
    const el = panelRef.current
    if (el) {
      el.style.transition = ''
      el.style.transform = ''
    }
  }, [open])

  useEffect(() => () => clearTimeout(closeTimer.current), [])

  function resetPanel(animate: boolean) {
    const el = panelRef.current
    if (!el) return
    el.style.transition = animate ? 'transform 220ms var(--ease-out-soft)' : ''
    el.style.transform = animate ? 'translateY(0)' : ''
  }

  function onDragStart(e: ReactPointerEvent<HTMLDivElement>) {
    if (closing || e.pointerType === 'mouse' || !open) return
    const target = e.target as HTMLElement
    if (target.closest('button, a, input, textarea, select, [role="button"]')) return
    drag.current = { id: e.pointerId, startY: e.clientY, startTime: performance.now(), dy: 0 }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // Pointer capture is a nicety; dragging still works without it.
    }
  }

  function onDragMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    d.dy = Math.max(0, e.clientY - d.startY)
    const el = panelRef.current
    if (!el) return
    el.style.transition = 'none'
    el.style.transform = `translateY(${d.dy}px)`
  }

  function onDragEnd(e: ReactPointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    const elapsed = Math.max(1, performance.now() - d.startTime)
    const velocity = d.dy / elapsed
    const dismiss = d.dy > DRAG_CLOSE_DISTANCE || (d.dy > DRAG_CLOSE_HINT && velocity > DRAG_CLOSE_VELOCITY)
    if (!dismiss) return resetPanel(true)
    if (!canAnimate()) return onClose()
    const el = panelRef.current
    if (!el) return onClose()
    // Finish the gesture ourselves so the panel doesn't jump back up before the exit animation.
    el.style.transition = `transform ${DRAG_CLOSE_MS}ms ease-in`
    el.style.transform = 'translateY(100%)'
    closeTimer.current = setTimeout(onClose, DRAG_CLOSE_MS - 20)
  }

  function onDragCancel(e: ReactPointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== e.pointerId) return
    drag.current = null
    resetPanel(true)
  }

  if (!open && !closing) return null
  const exiting = !open
  return (
    <div
      // Cover the visible viewport only: `inset-0` would put the lower half behind the keyboard.
      className={`fixed inset-x-0 z-50 flex items-end justify-center bg-scrim sm:items-center ${
        exiting ? 'pointer-events-none animate-backdrop-out' : 'animate-backdrop-in'
      }`}
      style={{ top: 'var(--vv-top, 0px)', height: 'var(--vv-height, 100dvh)' }}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title != null ? titleId : undefined}
        className={`pb-safe sheet-panel flex w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-border bg-surface shadow-sheet sm:rounded-2xl ${
          exiting ? 'animate-sheet-out sm:animate-dialog-out' : 'animate-sheet-in sm:animate-dialog-in'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="shrink-0 touch-none select-none"
          onPointerDown={onDragStart}
          onPointerMove={onDragMove}
          onPointerUp={onDragEnd}
          onPointerCancel={onDragCancel}
        >
          {/* Swipe affordance, phones only. */}
          <div className="flex justify-center pt-2.5 pb-0.5 sm:hidden">
            <span aria-hidden className="h-1 w-10 rounded-full bg-border" />
          </div>
          <div className="flex items-center justify-between gap-2 border-b border-border/50 px-4 pt-1.5 pb-3 sm:pt-3">
            <div id={titleId} className="min-w-0 flex-1 truncate font-semibold">
              <Frozen frozen={exiting}>{title}</Frozen>
            </div>
            <button
              aria-label="Close"
              className="-mr-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted transition-colors active:bg-surface-2"
              onClick={onClose}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <Frozen frozen={exiting}>{children}</Frozen>
        </div>
      </div>
    </div>
  )
}

/** Small centered loader; fades in only if loading takes more than a moment. */
export function Spinner({ className = '' }: { className?: string }) {
  return (
    <div role="status" className={`flex animate-fade-in justify-center p-8 [animation-delay:200ms] ${className}`}>
      <span aria-hidden className="h-5 w-5 animate-spin rounded-full border-2 border-border border-t-accent" />
      <span className="sr-only">Loading…</span>
    </div>
  )
}

/** Empty / not-found state. `icon` renders in a soft square above the title. */
export function EmptyState({
  title,
  children,
  icon,
  className = '',
}: {
  title: string
  children?: ReactNode
  icon?: ReactNode
  className?: string
}) {
  return (
    <div className={`flex animate-fade-in flex-col items-center gap-3 px-6 py-12 text-center ${className}`}>
      {icon && (
        <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-2xl border border-border/60 bg-surface text-muted shadow-card">
          {icon}
        </div>
      )}
      <div className="text-[15px] font-semibold">{title}</div>
      {children && <div className="max-w-xs text-sm leading-relaxed text-muted">{children}</div>}
    </div>
  )
}

/** Shimmering placeholder block. Decorative: mark the surrounding region as busy with text/aria. */
export function Skeleton({
  className = '',
  rounded = 'md',
}: {
  className?: string
  rounded?: 'sm' | 'md' | 'lg' | 'xl' | 'full'
}) {
  const radius = { sm: 'rounded-sm', md: 'rounded-md', lg: 'rounded-lg', xl: 'rounded-xl', full: 'rounded-full' }[rounded]
  return <div aria-hidden="true" className={`skeleton ${radius} ${className}`} />
}

type BadgeTone = 'neutral' | 'accent' | 'warning' | 'danger'

const badgeToneClass: Record<BadgeTone, string> = {
  neutral: 'bg-surface-2 text-muted',
  accent: 'bg-accent/15 text-accent',
  warning: 'bg-warning/15 text-warning',
  danger: 'bg-danger/15 text-danger',
}

/** Small status pill. Tones: neutral, accent (PR/active), warning (deload/warm-up), danger. */
export function Badge({
  tone = 'neutral',
  className = '',
  children,
}: {
  tone?: BadgeTone
  className?: string
  children: ReactNode
}) {
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-semibold whitespace-nowrap ${badgeToneClass[tone]} ${className}`}
    >
      {children}
    </span>
  )
}

/**
 * Circular progress ring. `value` is 0–1 (clamped); `size` and `stroke` are px. Children render
 * centered inside the ring (e.g. a percentage or an icon).
 */
export function ProgressRing({
  value,
  size = 56,
  stroke = 5,
  label,
  className = '',
  trackClassName = 'text-border/70',
  indicatorClassName = 'text-accent',
  children,
}: {
  value: number
  size?: number
  stroke?: number
  label?: string
  className?: string
  trackClassName?: string
  indicatorClassName?: string
  children?: ReactNode
}) {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0))
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  return (
    <div
      role="progressbar"
      aria-label={label ?? 'Progress'}
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={Number(clamped.toFixed(3))}
      aria-valuetext={`${Math.round(clamped * 100)}%`}
      className={`relative inline-flex shrink-0 items-center justify-center ${className}`}
      style={{ width: size, height: size }}
    >
      <svg aria-hidden width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeWidth={stroke} className={trackClassName} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          className={`${indicatorClassName} transition-[stroke-dashoffset] duration-500 ease-out`}
        />
      </svg>
      {children != null && (
        <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">{children}</div>
      )}
    </div>
  )
}

/** Accessible on/off switch (`role="switch"`). The 48×40 px hit area is thumb-friendly. */
export function Switch({
  checked,
  onChange,
  label,
  disabled = false,
  className = '',
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex h-10 w-12 shrink-0 items-center justify-center rounded-full transition-opacity active:opacity-80 disabled:pointer-events-none disabled:opacity-40 ${className}`}
    >
      <span
        aria-hidden
        className={`relative h-6 w-11 rounded-full transition-colors duration-200 ${checked ? 'bg-accent' : 'border border-border bg-surface-2'}`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full shadow-sm transition-transform duration-200 ${
            checked ? 'translate-x-5 bg-accent-ink' : 'bg-muted'
          }`}
        />
      </span>
    </button>
  )
}

/**
 * Segmented radio group with a sliding selection pill. `tone="subtle"` is the quiet chart-range
 * style; `tone="accent"` is the lime settings style. Segments are 40px tall for thumbs.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  tone = 'subtle',
  size = 'md',
  className = '',
}: {
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  label: string
  tone?: 'subtle' | 'accent'
  size?: 'sm' | 'md'
  className?: string
}) {
  const index = Math.max(0, options.findIndex((o) => o.value === value))
  const pad = size === 'sm' ? 'p-0.5' : 'p-1'
  const pillInset = size === 'sm' ? 'inset-y-0.5 left-0.5' : 'inset-y-1 left-1'
  const pillWidth = size === 'sm' ? `calc((100% - 0.25rem) / ${options.length})` : `calc((100% - 0.5rem) / ${options.length})`
  const minColumn = size === 'sm' ? '2.5rem' : '2.75rem'
  const pillTone = tone === 'accent' ? 'bg-accent' : 'bg-bg shadow-sm'
  const activeTone = tone === 'accent' ? 'text-accent-ink' : 'text-text'

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`relative grid shrink-0 rounded-lg bg-surface-2 ${pad} ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(${minColumn}, 1fr))` }}
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute rounded-md transition-transform duration-200 ease-out ${pillInset} ${pillTone}`}
        style={{ width: pillWidth, transform: `translateX(${index * 100}%)` }}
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
            className={`relative z-10 h-10 rounded-md font-medium whitespace-nowrap transition-colors duration-200 ${
              size === 'sm' ? 'px-2 text-xs' : 'px-3 text-sm'
            } ${active ? activeTone : 'text-muted active:text-text'}`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
