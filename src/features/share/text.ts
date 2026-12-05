// Pure text/layout/format helpers for the share card (no canvas here, so they are testable).
import type { PersonalRecord } from '../../domain/analytics'
import type { Unit, Workout } from '../../domain/types'
import { displayWeight } from '../../domain/units'
import { formatPRValue, PR_LABEL } from '../workout/logic'

/** Greedy word wrap using a measuring function (canvas `measureText` in production). */
export function wrapText(text: string, maxWidth: number, measure: (text: string) => number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    const words = paragraph.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      lines.push('')
      continue
    }
    let line = ''
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (line && measure(candidate) > maxWidth) {
        lines.push(line)
        line = word
      } else {
        line = candidate
      }
    }
    if (line) lines.push(line)
  }
  return lines
}

/** Shortens text to fit `maxWidth`, appending an ellipsis. Returns text unchanged when it fits. */
export function truncateText(
  text: string,
  maxWidth: number,
  measure: (text: string) => number,
  ellipsis = '…',
): string {
  if (measure(text) <= maxWidth) return text
  let lo = 0
  let hi = text.length
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2)
    if (measure(text.slice(0, mid) + ellipsis) <= maxWidth) lo = mid
    else hi = mid - 1
  }
  return text.slice(0, lo).trimEnd() + ellipsis
}

/** Keep at most `maxLines`, marking the last kept line when content was cut. */
export function collapseLines(lines: readonly string[], maxLines: number): string[] {
  if (maxLines <= 0) return []
  if (lines.length <= maxLines) return [...lines]
  const kept = lines.slice(0, maxLines)
  kept[maxLines - 1] = `${kept[maxLines - 1]}…`
  return kept
}

/** How many items of the given heights fit into `available` px (stops at the first overflow). */
export function fittingCount(heights: readonly number[], available: number): number {
  let used = 0
  let count = 0
  for (const height of heights) {
    if (used + height > available) break
    used += height
    count++
  }
  return count
}

export interface PRGroup {
  exerciseId: string
  records: PersonalRecord[]
}

/** PRs in the order their exercises first appear, one group per exercise. */
export function groupPRs(prs: readonly PersonalRecord[]): PRGroup[] {
  const groups = new Map<string, PersonalRecord[]>()
  for (const pr of prs) {
    const list = groups.get(pr.exerciseId)
    if (list) list.push(pr)
    else groups.set(pr.exerciseId, [pr])
  }
  return [...groups].map(([exerciseId, records]) => ({ exerciseId, records }))
}

/** "Heaviest weight 82.5 kg · Best est. 1RM 97 kg" */
export function describePRs(records: readonly PersonalRecord[], unit: Unit): string {
  return records.map((pr) => `${PR_LABEL[pr.kind]} ${formatPRValue(pr.kind, pr.value, unit)}`).join(' · ')
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Sat 5 Dec 2026" in local time. */
export function formatShareDate(ms: number): string {
  const d = new Date(ms)
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`
}

/** 12500 -> "12,500", deterministic (no locale surprises in tests or on device). */
export function groupThousands(value: number): string {
  const rounded = Math.round(Math.abs(value))
  return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export function formatShareVolume(kg: number, unit: Unit): string {
  return `${groupThousands(displayWeight(kg, unit))} ${unit}`
}

export function formatSetCount(n: number): string {
  return `${n} ${n === 1 ? 'set' : 'sets'}`
}

/** Download name: "lift-tracker-2026-12-05-push-day.png". */
export function shareFileName(workout: Pick<Workout, 'name' | 'startedAt'>): string {
  const d = new Date(workout.startedAt)
  const pad = (n: number) => String(n).padStart(2, '0')
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
  const slug = workout.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
  return `lift-tracker-${date}${slug ? `-${slug}` : ''}.png`
}
