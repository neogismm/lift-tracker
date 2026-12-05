import { lazy, Suspense, useMemo, useState } from 'react'
import { Button, Card, NumberInput, Sheet, Spinner } from '../../components/ui'
import { store, useBodyweight, useSettings } from '../../data/hooks'
import { bodyweightIdFor } from '../../data/store'
import type { BodyweightEntry, Unit } from '../../domain/types'
import { displayWeight, formatNumber, formatWeight, KG_PER_LB, unitToKg } from '../../domain/units'
import { ConfirmSheet } from '../settings/ConfirmSheet'
import {
  changeOverDays,
  formatEntryDate,
  formatSignedChange,
  latestEntry,
  localDateKey,
} from './bodyweight'

// Recharts is heavy; load it only when the card has a trend to show.
const BodyweightChart = lazy(() => import('./BodyweightChart').then((m) => ({ default: m.BodyweightChart })))

const MAX_KG = 500

/** Quick "today" log, latest value + 30-day change, and the 7-day average trend. */
export function BodyweightCard() {
  const entries = useBodyweight()
  const { unit } = useSettings()
  const [now] = useState(() => Date.now())
  const today = localDateKey(now)
  const todayEntry = entries.find((e) => e.date === today)
  const latest = latestEntry(entries)
  const change = useMemo(() => changeOverDays(entries, 30, now), [entries, now])
  const [sheetOpen, setSheetOpen] = useState(false)
  const [draft, setDraft] = useState<number | undefined>(undefined)

  const delta = change ? displayWeight(change.deltaKg, unit) : 0
  const changeLabel = change
    ? Math.abs(delta) < 0.05
      ? 'no change in 30 days'
      : `${formatSignedChange(delta)} ${unit} in 30 days`
    : undefined

  function commitToday() {
    const value = draft
    setDraft(undefined)
    if (value === undefined || !Number.isFinite(value) || value <= 0) return
    if (value > unitToDisplayMax(unit)) return
    const weightKg = unitToKg(value, unit)
    if (todayEntry && Math.abs(todayEntry.weightKg - weightKg) < 1e-9) return
    store.saveBodyweight({ id: bodyweightIdFor(today), date: today, weightKg, updatedAt: Date.now() })
  }

  return (
    <Card className="space-y-4">
      <div className="flex min-h-10 items-center justify-between gap-2">
        <h2 className="font-semibold">Bodyweight</h2>
        {entries.length > 0 && (
          <Button variant="ghost" onClick={() => setSheetOpen(true)}>
            All entries
          </Button>
        )}
      </div>

      {latest ? (
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-2xl font-semibold tabular-nums">
            {formatNumber(displayWeight(latest.weightKg, unit))}
            <span className="ml-1 text-sm font-normal text-muted">{unit}</span>
          </span>
          <span className="text-sm text-muted">{latest.date === today ? 'today' : formatEntryDate(latest.date, now)}</span>
          {changeLabel && <span className="text-sm text-muted">· {changeLabel}</span>}
        </div>
      ) : (
        <p className="text-sm text-muted">No entries yet. Log your weight below to start tracking your trend.</p>
      )}

      <div className="flex min-h-10 items-center justify-between gap-3">
        <div className="min-w-0">
          <label htmlFor="bodyweight-today" className="text-sm">
            Today
          </label>
          <div className="text-xs text-muted">{todayEntry ? 'Saved' : latest ? `Last logged ${formatEntryDate(latest.date, now)}` : 'Log your weight'}</div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="w-24">
            <NumberInput
              id="bodyweight-today"
              aria-label={`Bodyweight today in ${unit}`}
              value={todayEntry === undefined ? undefined : displayWeight(todayEntry.weightKg, unit)}
              onValueChange={setDraft}
              onFocus={() => setDraft(undefined)}
              onBlur={commitToday}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              placeholder="—"
            />
          </div>
          <span className="w-5 text-sm text-muted">{unit}</span>
        </div>
      </div>

      {entries.length >= 2 && (
        <Suspense fallback={<Spinner />}>
          <BodyweightChart entries={entries} unit={unit} />
        </Suspense>
      )}

      <AllEntriesSheet
        open={sheetOpen}
        entries={entries}
        unit={unit}
        now={now}
        onClose={() => setSheetOpen(false)}
      />
    </Card>
  )
}

function unitToDisplayMax(unit: Unit): number {
  return unit === 'kg' ? MAX_KG : MAX_KG / KG_PER_LB
}

function AllEntriesSheet({
  open,
  entries,
  unit,
  now,
  onClose,
}: {
  open: boolean
  entries: BodyweightEntry[]
  unit: Unit
  now: number
  onClose: () => void
}) {
  const [toDelete, setToDelete] = useState<BodyweightEntry | null>(null)
  return (
    <Sheet open={open} onClose={onClose} title="Bodyweight entries">
      <div className="divide-y divide-border/60 px-4">
        {entries.map((entry) => (
          <EntryRow key={entry.id} entry={entry} unit={unit} now={now} onDelete={() => setToDelete(entry)} />
        ))}
      </div>
      <ConfirmSheet
        open={toDelete !== null}
        title="Delete entry?"
        confirmLabel="Delete"
        danger
        onConfirm={() => toDelete && store.deleteBodyweight(toDelete.id)}
        onClose={() => setToDelete(null)}
      >
        {toDelete && (
          <p>
            Remove the {formatEntryDate(toDelete.date, now)} entry ({formatWeight(toDelete.weightKg, unit)})? This can't be
            undone.
          </p>
        )}
      </ConfirmSheet>
    </Sheet>
  )
}

function EntryRow({
  entry,
  unit,
  now,
  onDelete,
}: {
  entry: BodyweightEntry
  unit: Unit
  now: number
  onDelete: () => void
}) {
  const [draft, setDraft] = useState<number | undefined>(undefined)
  const label = entry.date === localDateKey(now) ? 'Today' : formatEntryDate(entry.date, now)

  function commit() {
    const value = draft
    setDraft(undefined)
    if (value === undefined || !Number.isFinite(value) || value <= 0) return
    if (value > unitToDisplayMax(unit)) return
    const weightKg = unitToKg(value, unit)
    if (Math.abs(entry.weightKg - weightKg) < 1e-9) return
    store.saveBodyweight({ ...entry, weightKg })
  }

  return (
    <div className="flex min-h-14 items-center gap-2 py-1">
      <div className="min-w-0 flex-1 truncate text-sm">{label}</div>
      <div className="w-24 shrink-0">
        <NumberInput
          aria-label={`Weight on ${formatEntryDate(entry.date, now)} in ${unit}`}
          value={displayWeight(entry.weightKg, unit)}
          onValueChange={setDraft}
          onFocus={() => setDraft(undefined)}
          onBlur={commit}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        />
      </div>
      <span className="w-5 text-sm text-muted">{unit}</span>
      <button
        type="button"
        aria-label={`Delete entry from ${formatEntryDate(entry.date, now)}`}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted active:bg-surface-2"
        onClick={onDelete}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
        </svg>
      </button>
    </div>
  )
}
