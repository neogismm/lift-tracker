import { useRef, useState } from 'react'
import { Button } from '../../components/ui'
import { store, useData, useExercises } from '../../data/hooks'
import { buildExport, exportFileName, parseImport, summarizeExport, toCsv } from '../../domain/exportImport'
import type { ExportData } from '../../domain/types'
import { ConfirmSheet } from './ConfirmSheet'
import { downloadText } from './download'
import { Section } from './fields'

const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
const plural = (n: number, word: string, pluralWord = `${word}s`) => `${n} ${n === 1 ? word : pluralWord}`

type Status = { kind: 'ok' | 'error'; text: string } | null

export function DataSection() {
  const data = useData()
  const { byId } = useExercises()
  const fileInput = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ data: ExportData; fileName: string } | null>(null)
  const [status, setStatus] = useState<Status>(null)

  const finished = data.workouts.filter((w) => w.endedAt !== undefined).length

  function exportJson() {
    downloadText(exportFileName('json'), JSON.stringify(buildExport(data), null, 2), 'application/json')
  }

  function exportCsv() {
    // BOM so Excel opens UTF-8 (×, é, emoji in notes) correctly.
    downloadText(exportFileName('csv'), '﻿' + toCsv(data.workouts, byId, data.settings.unit), 'text/csv;charset=utf-8')
  }

  async function onFile(file: File | undefined) {
    if (!file) return
    setStatus(null)
    try {
      setPending({ data: parseImport(await file.text()), fileName: file.name })
    } catch (e) {
      setStatus({ kind: 'error', text: `Couldn't import ${file.name}: ${e instanceof Error ? e.message : String(e)}` })
    }
  }

  function confirmImport() {
    if (!pending) return
    const { data: incoming } = pending
    const n = incoming.workouts.length
    store
      .replaceAll(incoming)
      .then(() => setStatus({ kind: 'ok', text: `Imported ${plural(n, 'workout')}.` }))
      .catch((e: unknown) => setStatus({ kind: 'error', text: `Import failed: ${e instanceof Error ? e.message : String(e)}` }))
  }

  const summary = pending ? summarizeExport(pending.data) : null

  return (
    <Section
      title="Data"
      footer="JSON is a full backup you can import again. CSV has one row per logged set, for spreadsheets."
    >
      <div className="text-sm text-muted">
        {plural(finished, 'workout')} · {plural(data.routines.length, 'routine')} ·{' '}
        {plural(data.customExercises.length, 'custom exercise')}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={exportJson}>Export JSON</Button>
        <Button onClick={exportCsv} disabled={data.workouts.length === 0}>
          Export CSV
        </Button>
      </div>
      <Button className="w-full" onClick={() => fileInput.current?.click()}>
        Import JSON…
      </Button>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={(e) => {
          void onFile(e.target.files?.[0])
          e.target.value = '' // allow picking the same file again
        }}
      />
      {status && (
        <p role="status" className={`text-sm ${status.kind === 'error' ? 'text-danger' : 'text-success'}`}>
          {status.text}
        </p>
      )}

      <ConfirmSheet
        open={pending !== null}
        title="Replace all data?"
        confirmLabel="Replace all"
        danger
        onConfirm={confirmImport}
        onClose={() => setPending(null)}
        extraAction={
          <Button className="w-full" onClick={exportJson}>
            Export current data first
          </Button>
        }
      >
        {pending && summary && (
          <>
            <p className="break-all text-muted">{pending.fileName}</p>
            <ul className="space-y-1 rounded-lg bg-surface-2 p-3">
              <li>
                {plural(summary.workouts, 'workout')} ({plural(summary.sets, 'logged set')})
                {summary.firstWorkoutAt !== undefined && summary.lastWorkoutAt !== undefined && (
                  <span className="text-muted">
                    {' '}
                    · {fmtDate(summary.firstWorkoutAt)} – {fmtDate(summary.lastWorkoutAt)}
                  </span>
                )}
              </li>
              <li>{plural(summary.routines, 'routine')}</li>
              <li>{plural(summary.customExercises, 'custom exercise')}</li>
              <li>{plural(summary.bodyweight ?? 0, 'bodyweight entry', 'bodyweight entries')}</li>
              <li>{plural(summary.exerciseMeta, 'exercise')} with notes or custom steps</li>
              <li>
                Settings: {pending.data.settings.unit}, {pending.data.settings.defaultSets} ×{' '}
                {pending.data.settings.defaultRepMin}–{pending.data.settings.defaultRepMax}
              </li>
              {pending.data.exportedAt > 0 && <li className="text-muted">Exported {fmtDate(pending.data.exportedAt)}</li>}
            </ul>
            <p className="font-medium text-danger">
              This replaces all data — every current workout, routine, custom exercise and setting is deleted. This
              can't be undone.
            </p>
          </>
        )}
      </ConfirmSheet>
    </Section>
  )
}
