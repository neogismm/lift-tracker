import { Card } from '../../components/ui'
import { AREA_ROWS } from '../../domain/muscleAreas'
import { draftCoverage, type AreaStatus, type DraftDay } from '../../domain/routineDraft'
import type { Exercise } from '../../domain/types'

const STATUS: Record<AreaStatus, { className: string; label: string }> = {
  yours: { className: 'border-transparent bg-border/80 text-text', label: 'You train this' },
  added: { className: 'border-transparent bg-accent font-semibold text-accent-ink', label: 'Added' },
  none: { className: 'border-dashed border-field text-muted', label: 'Not covered' },
}
const ORDER: AreaStatus[] = ['yours', 'added', 'none']

/** Every muscle area at a glance: trained already, added by the draft, or not covered. */
export function DraftCoverage({ days, byId }: { days: readonly DraftDay[]; byId: Map<string, Exercise> }) {
  const statusOf = draftCoverage(days, byId)
  const rows = AREA_ROWS.map((row) => ({ label: row.label, cells: row.cells.map((c) => ({ label: c.label, status: statusOf(c.areas) })) }))
  const all = rows.flatMap((r) => r.cells.map((c) => c.status))
  const covered = all.filter((s) => s !== 'none').length

  return (
    <Card>
      <h2 className="text-[0.9375rem] font-semibold">Muscles covered</h2>
      <p className="mt-0.5 text-[0.8125rem] text-muted">
        {covered} of {all.length} areas
      </p>
      <dl className="mt-3 flex flex-col gap-1.5">
        {rows.map((row) => (
          <div key={row.label} className="flex items-center gap-2">
            <dt className="w-[4.5rem] shrink-0 text-[0.8125rem] font-medium">{row.label}</dt>
            <dd className="flex min-w-0 flex-1 flex-wrap gap-1">
              {row.cells.map((cell) => (
                <span
                  key={cell.label}
                  className={`flex min-h-7 flex-auto items-center justify-center rounded-md border px-1 text-xs whitespace-nowrap ${STATUS[cell.status].className}`}
                >
                  {cell.status === 'added' && <span aria-hidden>+</span>}
                  {cell.label}
                  <span className="sr-only">: {STATUS[cell.status].label.toLowerCase()}</span>
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
      <ul aria-hidden className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
        {ORDER.filter((s) => all.includes(s)).map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <span className={`h-3 w-3.5 rounded-[3px] border ${STATUS[s].className}`} />
            {STATUS[s].label}
          </li>
        ))}
      </ul>
    </Card>
  )
}
