import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui'
import { store, useBodyweight, useSettings } from '../../data/hooks'
import { newestBodyweight } from '../../data/store'
import { DEFAULT_STEPS } from '../../domain/defaults'
import { EQUIPMENT, type Equipment, type Unit } from '../../domain/types'
import { distanceUnit, formatWeight } from '../../domain/units'
import { paths } from '../../paths'
import { RestTimeSelect } from '../workout/RestTimeSelect'
import { ConfirmSheet } from './ConfirmSheet'
import { DecimalField, Row, Section, Segmented } from './fields'

export function UnitsSection() {
  const { unit } = useSettings()
  return (
    <Section title="Units" footer="Weights are stored in kg and converted for display, so switching never changes your data.">
      <Row label="Weight" hint={`Distances in ${distanceUnit(unit)}`}>
        <Segmented<Unit>
          label="Weight unit"
          value={unit}
          options={[
            { value: 'kg', label: 'kg' },
            { value: 'lb', label: 'lb' },
          ]}
          onChange={(u) => u !== unit && store.updateSettings({ unit: u })}
        />
      </Row>
    </Section>
  )
}

export function DefaultsSection() {
  const s = useSettings()
  return (
    <Section title="New exercise defaults" footer="Used when you add an exercise to a routine or workout.">
      <Row label="Sets">
        <DecimalField
          aria-label="Default sets"
          integer
          min={1}
          max={20}
          value={s.defaultSets}
          onCommit={(v) => v !== undefined && store.updateSettings({ defaultSets: v })}
        />
      </Row>
      <Row label="Rep range">
        <DecimalField
          aria-label="Minimum reps"
          integer
          min={1}
          max={100}
          value={s.defaultRepMin}
          onCommit={(v) =>
            v !== undefined && store.updateSettings({ defaultRepMin: v, defaultRepMax: Math.max(v, s.defaultRepMax) })
          }
        />
        <span className="text-muted">–</span>
        <DecimalField
          aria-label="Maximum reps"
          integer
          min={1}
          max={100}
          value={s.defaultRepMax}
          onCommit={(v) =>
            v !== undefined && store.updateSettings({ defaultRepMax: v, defaultRepMin: Math.min(v, s.defaultRepMin) })
          }
        />
      </Row>
    </Section>
  )
}

const EQUIPMENT_LABEL: Record<Equipment, { label: string; hint?: string }> = {
  barbell: { label: 'Barbell' },
  dumbbell: { label: 'Dumbbell', hint: 'per hand' },
  kettlebell: { label: 'Kettlebell' },
  machine: { label: 'Machine' },
  cable: { label: 'Cable' },
  bodyweight: { label: 'Bodyweight', hint: 'added / assisted' },
  band: { label: 'Band' },
  other: { label: 'Other' },
}

export function RestSection() {
  const { restSeconds } = useSettings()
  return (
    <Section title="Rest timer" footer="Starts when you log a set (not after drop sets). Exercises can override it from their menu.">
      <Row label="Rest between sets">
        <RestTimeSelect aria-label="Rest between sets" value={restSeconds} onChange={(v) => store.updateSettings({ restSeconds: v })} />
      </Row>
    </Section>
  )
}

export function StepsSection() {
  const { unit, steps } = useSettings()
  const [confirmReset, setConfirmReset] = useState(false)
  const table = steps[unit]
  const isDefault = EQUIPMENT.every((eq) => table[eq] === DEFAULT_STEPS[unit][eq])

  const setStep = (eq: Equipment, v: number) =>
    store.updateSettings({ steps: { ...steps, [unit]: { ...table, [eq]: v } } })

  return (
    <Section
      title={`Weight steps (${unit})`}
      footer="Smallest jump the progression suggests per equipment. 0 = no rounding. Individual exercises can override this."
    >
      <div className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
        {EQUIPMENT.map((eq) => (
          <Row key={eq} label={EQUIPMENT_LABEL[eq].label} hint={EQUIPMENT_LABEL[eq].hint}>
            <DecimalField
              aria-label={`${EQUIPMENT_LABEL[eq].label} step in ${unit}`}
              min={0}
              max={100}
              value={table[eq]}
              onCommit={(v) => v !== undefined && setStep(eq, v)}
            />
            <span className="w-5 text-sm text-muted">{unit}</span>
          </Row>
        ))}
      </div>
      <Button className="w-full" disabled={isDefault} onClick={() => setConfirmReset(true)}>
        Reset {unit} steps to defaults
      </Button>
      <ConfirmSheet
        open={confirmReset}
        title="Reset weight steps?"
        confirmLabel="Reset"
        onConfirm={() => store.updateSettings({ steps: { ...steps, [unit]: { ...DEFAULT_STEPS[unit] } } })}
        onClose={() => setConfirmReset(false)}
      >
        <p>
          All {unit} steps go back to the defaults (barbell {DEFAULT_STEPS[unit].barbell} {unit}, dumbbell{' '}
          {DEFAULT_STEPS[unit].dumbbell} {unit} …). Per-exercise overrides are kept.
        </p>
      </ConfirmSheet>
    </Section>
  )
}

export function BodyweightSection() {
  const { unit, bodyweightGoalKg } = useSettings()
  const latest = newestBodyweight(useBodyweight())
  const hint = latest
    ? `Latest ${formatWeight(latest.weightKg, unit)}${bodyweightGoalKg != null ? ` · goal ${formatWeight(bodyweightGoalKg, unit)}` : ''}`
    : 'No weigh-ins yet'
  return (
    <Section title="Bodyweight">
      <Link to={paths.bodyweight()} className="-mx-4 -my-4 flex min-h-14 items-center gap-3 rounded-xl px-4 py-2 transition-colors active:bg-surface-2">
        <div className="min-w-0 flex-1">
          <div className="text-sm">Bodyweight log</div>
          <div className="truncate text-xs text-muted">{hint}</div>
        </div>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="shrink-0 text-muted/70">
          <path d="M9 18l6-6-6-6" />
        </svg>
      </Link>
    </Section>
  )
}
