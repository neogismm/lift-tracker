// CONTRACT (owned by T2): props are fixed; T2 upgrades the internals
// (muscle/equipment filters, recent exercises, create-custom shortcut).
import { useMemo, useState } from 'react'
import { useExercises } from '../data/hooks'
import { Sheet, TextInput } from './ui'

export interface ExercisePickerProps {
  open: boolean
  onClose: () => void
  onSelect: (exerciseId: string) => void
  title?: string
}

export function ExercisePicker({ open, onClose, onSelect, title = 'Add exercise' }: ExercisePickerProps) {
  const { all } = useExercises()
  const [q, setQ] = useState('')
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return needle ? all.filter((e) => e.name.toLowerCase().includes(needle)) : all
  }, [all, q])

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="sticky top-0 bg-surface p-3">
        <TextInput autoFocus placeholder="Search exercises" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <ul>
        {results.map((e) => (
          <li key={e.id}>
            <button
              className="w-full px-4 py-3 text-left active:bg-surface-2"
              onClick={() => {
                onSelect(e.id)
                onClose()
              }}
            >
              <div>{e.name}</div>
              <div className="text-xs text-muted capitalize">
                {e.equipment} · {e.primaryMuscles.join(', ')}
              </div>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}
