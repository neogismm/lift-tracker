/** Reps above this are too unreliable for a 1RM estimate. */
export const MAX_RELIABLE_REPS = 15

/** Epley estimated 1RM. Same unit in and out. Null when the estimate would be meaningless. */
export function estimate1RM(weight: number, reps: number): number | null {
  if (!(weight > 0) || !(reps >= 1) || reps > MAX_RELIABLE_REPS) return null
  if (reps === 1) return weight
  return weight * (1 + reps / 30)
}

/** Reps you should manage at `weight` given an estimated 1RM (inverse Epley, floored). */
export function predictReps(oneRepMax: number, weight: number): number {
  if (!(weight > 0) || !(oneRepMax > 0)) return 0
  if (weight >= oneRepMax) return weight === oneRepMax ? 1 : 0
  return Math.floor(30 * (oneRepMax / weight - 1) + 1e-9)
}
