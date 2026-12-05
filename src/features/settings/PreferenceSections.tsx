import { useState } from 'react'
import { Button } from '../../components/ui'
import { store, useSettings } from '../../data/hooks'
import { DEFAULT_STEPS } from '../../domain/defaults'
import { EQUIPMENT, type Equipment, type Unit } from '../../domain/types'
import { displayWeight, distanceUnit, unitToKg } from '../../domain/units'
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
  const { unit, bodyweightKg } = useSettings()
  return (
    <Section title="Body" footer="Optional. Leave empty if you don't want to track it.">
      <Row label="Bodyweight">
        <DecimalField
          aria-label={`Bodyweight in ${unit}`}
          allowEmpty
          min={0}
          max={unit === 'kg' ? 500 : 1100}
          placeholder="—"
          value={bodyweightKg === undefined ? undefined : displayWeight(bodyweightKg, unit)}
          onCommit={(v) => store.updateSettings({ bodyweightKg: v === undefined ? undefined : unitToKg(v, unit) })}
        />
        <span className="w-5 text-sm text-muted">{unit}</span>
      </Row>
    </Section>
  )
}
