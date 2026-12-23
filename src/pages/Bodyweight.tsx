import { useState } from 'react'
import { Button, EmptyState, Page, PageHeader } from '../components/ui'
import { store, useBodyweight, useSettings } from '../data/hooks'
import type { BodyweightEntry } from '../domain/types'
import { HistoryList, Overview, ScaleIcon, TrendCard } from '../features/bodyweight/BodyweightSections'
import { GoalSheet, LogWeightSheet } from '../features/bodyweight/WeightSheets'
import { useToday } from '../features/today/useNow'
import { UndoToast } from '../features/workout/UndoToast'
import { useUndoNotice } from '../features/workout/useUndoNotice'

export default function Bodyweight() {
  const entries = useBodyweight()
  const { unit, bodyweightGoalKg } = useSettings()
  const now = useToday()
  const undo = useUndoNotice()
  const [logOpen, setLogOpen] = useState(false)
  const [editing, setEditing] = useState<BodyweightEntry | null>(null)
  const [goalOpen, setGoalOpen] = useState(false)

  return (
    <>
      <PageHeader title="Bodyweight" back />
      <Page className="space-y-5">
        {entries.length === 0 ? (
          <EmptyState icon={<ScaleIcon />} title="Track your bodyweight">
            <p>Weigh in a few mornings a week. The 7-day average evens out the day-to-day swings from water and food.</p>
            <Button variant="primary" className="mt-4" onClick={() => setLogOpen(true)}>
              Log weight
            </Button>
          </EmptyState>
        ) : (
          <>
            <Overview
              entries={entries}
              unit={unit}
              goalKg={bodyweightGoalKg}
              now={now}
              onLog={() => setLogOpen(true)}
              onGoal={() => setGoalOpen(true)}
            />
            {entries.length >= 2 ? (
              <TrendCard entries={entries} unit={unit} goalKg={bodyweightGoalKg} now={now} />
            ) : (
              <p className="px-1 text-sm text-muted">Log a few more days and your trend shows up here.</p>
            )}
            <HistoryList entries={entries} unit={unit} now={now} onEdit={setEditing} />
          </>
        )}
      </Page>

      <LogWeightSheet open={logOpen} onClose={() => setLogOpen(false)} />
      <LogWeightSheet open={editing != null} entry={editing ?? undefined} onClose={() => setEditing(null)} />
      <GoalSheet
        open={goalOpen}
        onClose={() => setGoalOpen(false)}
        onRemoved={(goalKg) => undo.show('Goal removed', () => store.updateSettings({ bodyweightGoalKg: goalKg }))}
      />
      <UndoToast notice={undo.notice} onDismiss={undo.dismiss} />
    </>
  )
}
