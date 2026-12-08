import { DEFAULT_REST_SECONDS, REST_CHOICES, formatRest } from './rest'

/**
 * Native select for a rest time (the phone's own picker). With `defaultSeconds`, the first option is
 * "Default (2:00)" and stands for `undefined` (no override).
 */
export function RestTimeSelect({
  value,
  onChange,
  defaultSeconds,
  id,
  'aria-label': ariaLabel,
}: {
  value: number | undefined
  onChange: (seconds: number | undefined) => void
  defaultSeconds?: number
  id?: string
  'aria-label'?: string
}) {
  const allowDefault = defaultSeconds !== undefined
  const current = value ?? (allowDefault ? '' : DEFAULT_REST_SECONDS)
  const choices: number[] = [...REST_CHOICES]
  if (typeof current === 'number' && !choices.includes(current)) choices.push(current)
  choices.sort((a, b) => a - b)
  return (
    <select
      id={id}
      aria-label={ariaLabel}
      value={String(current)}
      onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
      className="h-10 rounded-lg border border-border bg-surface-2 px-3 text-sm text-text tabular-nums focus:border-accent focus:outline-none"
    >
      {allowDefault && <option value="">Default ({formatRest(defaultSeconds)})</option>}
      {choices.map((s) => (
        <option key={s} value={String(s)}>
          {formatRest(s)}
        </option>
      ))}
    </select>
  )
}
