import { useState } from 'react'
import { Button, NumberInput, Sheet } from '../../components/ui'
import { store, useSettings } from '../../data/hooks'
import type { PlateConfig, Unit } from '../../domain/types'
import { displayWeight, formatNumber, round } from '../../domain/units'
import { BarbellDiagram } from './BarbellDiagram'
import {
  DEFAULT_PLATE_CONFIG,
  editablePlateConfig,
  loadPlates,
  normalizePlates,
  plateSizeOptions,
  resolvePlateConfig,
  type PlateResult,
} from './plates'

export interface PlateCalculatorProps {
  open: boolean
  onClose: () => void
  /** Starting weight (kg, total bar load — per-hand never applies to barbells). Undefined = empty. */
  initialWeightKg: number | undefined
  unit: Unit
}

/** Bottom sheet: weight → plates per side, editable bar + plate inventory (saved to settings.plateConfig). */
export function PlateCalculatorSheet({ open, onClose, initialWeightKg, unit }: PlateCalculatorProps) {
  return (
    <Sheet open={open} onClose={onClose} title="Plate calculator">
      {/* Remounts on every open, so the weight always starts from the current working set. */}
      {open && <PlateCalculatorBody initialWeightKg={initialWeightKg} unit={unit} />}
    </Sheet>
  )
}

function PlateCalculatorBody({ initialWeightKg, unit }: { initialWeightKg: number | undefined; unit: Unit }) {
  const settings = useSettings()
  const [weight, setWeight] = useState<number | undefined>(() =>
    initialWeightKg != null && Number.isFinite(initialWeightKg) ? displayWeight(initialWeightKg, unit) : undefined,
  )
  const [config, setConfig] = useState<PlateConfig>(() => editablePlateConfig(settings.plateConfig))
  const [showConfig, setShowConfig] = useState(false)

  const resolved = resolvePlateConfig(config, unit)
  const configuredStep = settings.steps[unit]?.barbell
  const step = configuredStep > 0 ? configuredStep : unit === 'kg' ? 2.5 : 5
  const result = weight != null && Number.isFinite(weight) ? loadPlates(weight, unit, config) : null
  const maxPlate = Math.max(0, ...resolved.plates, ...(result?.plates ?? []))

  const nudge = (dir: -1 | 1) => {
    setWeight((current) => {
      const base = current ?? (dir === 1 ? resolved.bar : 0)
      return Math.max(0, round(base + dir * step, 2))
    })
  }

  const save = (next: PlateConfig) => {
    setConfig(next)
    store.updateSettings({ plateConfig: next })
  }

  const setBar = (value: number | undefined) => {
    if (value == null || !Number.isFinite(value) || value < 0) return
    setConfig((current) => ({ ...current, bar: { ...current.bar, [unit]: value } }))
  }

  const togglePlate = (size: number) => {
    const current = config.plates[unit]
    const plates = current.includes(size) ? current.filter((p) => p !== size) : normalizePlates([...current, size])
    save({ ...config, plates: { ...config.plates, [unit]: plates } })
  }

  const resetUnit = () => {
    save({
      bar: { ...config.bar, [unit]: DEFAULT_PLATE_CONFIG.bar[unit] },
      plates: { ...config.plates, [unit]: [...DEFAULT_PLATE_CONFIG.plates[unit]] },
    })
  }

  return (
    <div className="flex flex-col gap-4 p-4">
      <div>
        <div className="mb-1.5 text-xs tracking-wide text-muted uppercase">Total weight</div>
        <div className="flex items-stretch gap-2">
          <Button
            size="lg"
            aria-label={`Decrease weight by ${formatNumber(step)} ${unit}`}
            className="w-12 shrink-0 px-0 text-xl"
            onClick={() => nudge(-1)}
          >
            −
          </Button>
          <div className="relative min-w-0 flex-1">
            <NumberInput
              aria-label={`Total weight in ${unit}`}
              className="h-12 pr-9 text-xl font-semibold"
              value={weight}
              onValueChange={setWeight}
              placeholder="0"
            />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted">{unit}</span>
          </div>
          <Button
            size="lg"
            aria-label={`Increase weight by ${formatNumber(step)} ${unit}`}
            className="w-12 shrink-0 px-0 text-xl"
            onClick={() => nudge(1)}
          >
            +
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border/60 bg-bg/40 px-3 py-3">
        {result == null ? (
          <p className="py-8 text-center text-sm text-muted">Enter a weight to see the plates.</p>
        ) : result.status === 'below-bar' ? (
          <div className="flex flex-col items-center gap-1">
            <BarbellDiagram plates={[]} maxPlate={maxPlate} unit={unit} />
            <p className="text-center text-sm text-warning">
              Below the bar weight — an empty bar is {formatNumber(result.bar)} {unit}.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <BarbellDiagram plates={result.plates} maxPlate={maxPlate} unit={unit} />
            <p className="text-center text-sm">
              <span className="text-muted">Per side:</span>{' '}
              {result.plates.length === 0 ? (
                <span className="text-muted">just the bar</span>
              ) : (
                <>
                  <span className="font-medium tabular-nums">{result.plates.map((p) => formatNumber(p)).join(' + ')}</span>{' '}
                  <span className="text-muted">{unit}</span>
                </>
              )}
            </p>
            {result.status === 'exact' && result.plates.length > 0 && (
              <p className="text-center text-xs text-muted">
                Bar {formatNumber(result.bar)} {unit} + {formatNumber(result.perSide)} {unit} each side = {formatNumber(result.total)}{' '}
                {unit}
              </p>
            )}
            {result.status === 'inexact' && <InexactNotice result={result} unit={unit} onPick={setWeight} />}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-border/60">
        <button
          type="button"
          aria-expanded={showConfig}
          className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-3 text-sm font-medium active:bg-surface-2"
          onClick={() => setShowConfig((v) => !v)}
        >
          <span>Bar &amp; plates</span>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
            className={`text-muted transition-transform ${showConfig ? 'rotate-180' : ''}`}
          >
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>

        {showConfig && (
          <div className="flex animate-fade-in flex-col gap-4 border-t border-border/60 p-3">
            <div className="flex items-center justify-between gap-3">
              <label htmlFor="plate-bar-weight" className="text-sm">
                Bar weight
              </label>
              <div className="flex items-center gap-2">
                <div className="w-24 shrink-0">
                  <NumberInput
                    id="plate-bar-weight"
                    aria-label={`Bar weight in ${unit}`}
                    value={config.bar[unit]}
                    onValueChange={setBar}
                    onBlur={() => store.updateSettings({ plateConfig: config })}
                  />
                </div>
                <span className="w-6 text-sm text-muted">{unit}</span>
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-sm">Available plates ({unit})</div>
              <div className="grid grid-cols-4 gap-1.5">
                {plateSizeOptions(config, unit).map((size) => {
                  const active = config.plates[unit].includes(size)
                  return (
                    <Button
                      key={size}
                      aria-label={`${formatNumber(size)} ${unit} plate`}
                      aria-pressed={active}
                      variant={active ? 'primary' : 'secondary'}
                      className="px-0 tabular-nums"
                      onClick={() => togglePlate(size)}
                    >
                      {formatNumber(size)}
                    </Button>
                  )
                })}
              </div>
              <p className="mt-1.5 text-xs text-muted">Unlimited pairs of the plates you tick. Bar is not included.</p>
            </div>

            <Button variant="ghost" className="w-full text-muted" onClick={resetUnit}>
              Reset {unit} bar &amp; plates to defaults
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

function InexactNotice({ result, unit, onPick }: { result: PlateResult; unit: Unit; onPick: (weight: number) => void }) {
  const { nearestAbove, nearestBelow } = result
  if (nearestAbove == null) {
    return (
      <p className="rounded-lg bg-warning/10 px-3 py-2 text-center text-xs text-warning">
        No plate sizes selected — tick some under Bar &amp; plates to make {formatNumber(result.weight)} {unit}.
      </p>
    )
  }
  return (
    <div className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">
      <p className="text-center">
        Cannot make {formatNumber(result.weight)} {unit} exactly.
        {result.remainder > 0 && ` ${formatNumber(result.remainder)} ${unit} short.`} Nearest: {formatNumber(nearestBelow)} /{' '}
        {formatNumber(nearestAbove)} {unit}
      </p>
      <div className="mt-2 flex justify-center gap-2">
        <Button onClick={() => onPick(nearestBelow)}>Use {formatNumber(nearestBelow)}</Button>
        <Button onClick={() => onPick(nearestAbove)}>Use {formatNumber(nearestAbove)}</Button>
      </div>
    </div>
  )
}
