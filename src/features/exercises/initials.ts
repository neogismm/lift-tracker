/** "Bench Press (Barbell)" → "BP", "Pullups" → "PU", "Plank" → "PL". */
export function initialsFor(name: string): string {
  // Parenthetical equipment names don't help distinguish exercises.
  const words = name
    .replace(/\([^)]*\)/g, ' ')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
  if (words.length === 0) return '?'
  const first = words[0][0] ?? ''
  const second = words.length > 1 ? words[1][0] : (words[0][1] ?? '')
  return `${first}${second}`.toUpperCase()
}
