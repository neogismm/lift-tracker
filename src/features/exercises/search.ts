// Exercise search + filters. Pure TS (no React) so it is cheap to test and fast on a phone:
// the index is built once per exercise list, each keystroke is a linear scan of ~900 entries.
import type { Equipment, Exercise, Muscle } from '../../domain/types'

export interface ExerciseFilter {
  query: string
  /** Match any of these (primary muscles). Empty = all. */
  muscles: Muscle[]
  /** Match any of these. Empty = all. */
  equipment: Equipment[]
  customOnly: boolean
}

export const EMPTY_FILTER: ExerciseFilter = { query: '', muscles: [], equipment: [], customOnly: false }

export function isFilterActive(f: ExerciseFilter): boolean {
  return f.query.trim() !== '' || f.muscles.length > 0 || f.equipment.length > 0 || f.customOnly
}

/** Lowercase, strip accents and punctuation: "Farmer's Walk (Dumbbell)" → "farmers walk dumbbell". */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Shorthands that apply to every exercise (aliases cover exercise-specific ones like "rdl"). */
const SYNONYMS: Record<string, string> = {
  db: 'dumbbell',
  dbs: 'dumbbell',
  bb: 'barbell',
  kb: 'kettlebell',
  kbs: 'kettlebell',
  bw: 'bodyweight',
}

/**
 * Words of a field squashed together, remembering where each word starts. A query token matches
 * when the squashed text starts with it at a word start — so "pullup" matches "Pull-Up",
 * "bench pr" matches "Bench Press", but "row" doesn't match "Narrow".
 * Short tokens (≤ 3 chars) must stay inside one word, so "ab" doesn't match "… to a Bench".
 */
interface Field {
  text: string
  starts: number[]
}

const MIN_SPANNING_TOKEN = 4

function toField(normalized: string): Field {
  const words = normalized.split(' ').filter(Boolean)
  const starts: number[] = []
  let text = ''
  for (const w of words) {
    starts.push(text.length)
    text += w
  }
  return { text, starts }
}

function fieldHas(f: Field, token: string): boolean {
  for (let i = 0; i < f.starts.length; i++) {
    const s = f.starts[i]
    if (!f.text.startsWith(token, s)) continue
    const wordEnd = f.starts[i + 1] ?? f.text.length
    if (token.length >= MIN_SPANNING_TOKEN || s + token.length <= wordEnd) return true
  }
  return false
}

interface Entry {
  exercise: Exercise
  name: string
  nameField: Field
  aliases: string[]
  aliasFields: Field[]
  muscleField: Field
  popular: boolean
}

export interface SearchIndex {
  entries: Entry[]
}

export function buildSearchIndex(exercises: Exercise[]): SearchIndex {
  return {
    entries: exercises.map((exercise) => {
      const name = normalize(exercise.name)
      const aliases = (exercise.aliases ?? []).map(normalize)
      return {
        exercise,
        name,
        nameField: toField(name),
        aliases,
        aliasFields: aliases.map(toField),
        muscleField: toField(normalize([...exercise.primaryMuscles, exercise.equipment].join(' '))),
        // Curated (has aliases) and the user's own exercises rank above obscure variants.
        popular: exercise.isCustom || aliases.length > 0,
      }
    }),
  }
}

/** Plural/synonym variants of a query token, all squashed (no spaces). */
function variants(token: string): string[] {
  const out = [token]
  if (token.length > 3 && token.endsWith('es')) out.push(token.slice(0, -2))
  if (token.length > 2 && token.endsWith('s')) out.push(token.slice(0, -1))
  const syn = SYNONYMS[token]
  if (syn) out.push(syn)
  return out
}

function matches(f: Field, token: string[]): boolean {
  return token.some((v) => fieldHas(f, v))
}

function passesFilters(e: Exercise, f: ExerciseFilter): boolean {
  if (f.customOnly && !e.isCustom) return false
  if (f.equipment.length && !f.equipment.includes(e.equipment)) return false
  if (f.muscles.length && !e.primaryMuscles.some((m) => f.muscles.includes(m))) return false
  return true
}

/**
 * Filters + searches. Without a query the input order is kept (callers pass name-sorted lists);
 * with a query results are ranked: exact name/alias, then name matches before alias matches,
 * popular before obscure, prefix before mid-name, shorter names first.
 */
export function searchExercises(index: SearchIndex, filter: ExerciseFilter): Exercise[] {
  const q = normalize(filter.query)
  const candidates = index.entries.filter((en) => passesFilters(en.exercise, filter))
  if (!q) return candidates.map((en) => en.exercise)

  const tokens = q.split(' ').map(variants)
  const qSquashed = q.replace(/ /g, '')
  const scored: { entry: Entry; score: number }[] = []

  for (const en of candidates) {
    let inName = true
    let inNameOrAlias = true
    let ok = true
    for (const t of tokens) {
      if (matches(en.nameField, t)) continue
      inName = false
      if (en.aliasFields.some((a) => matches(a, t))) continue
      inNameOrAlias = false
      if (matches(en.muscleField, t)) continue
      ok = false
      break
    }
    if (!ok) continue
    const exact = en.name === q || en.aliases.includes(q)
    const prefix = en.nameField.text.startsWith(qSquashed) || en.aliasFields.some((a) => a.text.startsWith(qSquashed))
    const score =
      (exact ? 0 : 100) + (inName ? 0 : inNameOrAlias ? 20 : 40) + (prefix ? 0 : 5) + (en.popular ? 0 : 10)
    scored.push({ entry: en, score })
  }

  scored.sort(
    (a, b) =>
      a.score - b.score ||
      a.entry.exercise.name.length - b.entry.exercise.name.length ||
      a.entry.exercise.name.localeCompare(b.entry.exercise.name),
  )
  return scored.map((s) => s.entry.exercise)
}
