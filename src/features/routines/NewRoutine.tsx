import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Page, PageHeader, TextInput } from '../../components/ui'
import { store, useData } from '../../data/hooks'
import { MAX_NAME_LENGTH } from '../../domain/types'
import { paths } from '../../paths'
import { needsActiveRoutine, routineFromTemplate, TEMPLATES, type RoutineTemplate } from './routineModel'

/** `/routines/new`: pick a template → the routine is created and the editor opens on its real id. */
export function NewRoutine() {
  const navigate = useNavigate()
  const { settings, routines } = useData()
  const [name, setName] = useState('')

  function create(template: RoutineTemplate) {
    const routine = routineFromTemplate(template, name)
    store.saveRoutine(routine)
    if (needsActiveRoutine(settings, routines)) store.updateSettings({ activeRoutineId: routine.id })
    navigate(paths.routine(routine.id), { replace: true })
  }

  return (
    <>
      <PageHeader title="New routine" back />
      <Page className="flex flex-col gap-4">
        <TextInput aria-label="Routine name" placeholder="Name (optional)" maxLength={MAX_NAME_LENGTH} value={name} onChange={(e) => setName(e.target.value)} />
        <div>
          <h2 className="mb-2 text-sm font-medium text-muted">Start from</h2>
          <ul className="flex flex-col gap-2">
            {TEMPLATES.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => create(t)}
                  className="flex min-h-14 w-full flex-col justify-center rounded-xl border border-border/60 bg-surface px-4 py-3 text-left transition-colors active:bg-surface-2"
                >
                  <span className="font-semibold">{t.label}</span>
                  <span className="text-sm text-muted">
                    {t.id === 'blank' ? 'One empty day — build it your way' : `${t.days.length} days: ${t.days.join(' · ')}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Page>
    </>
  )
}
