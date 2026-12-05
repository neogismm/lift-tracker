import type { Exercise } from '../../domain/types'

/** Display name, falling back to a readable form of the id for unknown/deleted exercises. */
export function exerciseName(byId: Map<string, Exercise>, id: string): string {
  return byId.get(id)?.name ?? (id.replace(/^(lib|custom):/, '').replace(/_/g, ' ') || 'Unknown exercise')
}
