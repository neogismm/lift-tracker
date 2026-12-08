// Shared per-row action state for the friend request buttons: one action at a time per list, with
// the failing row's message shown inline instead of a toast.
import { useState } from 'react'

export interface RowActionState {
  /** Id of the row whose action is running, if any. */
  pending: string | null
  /** The last failure, tied to its row. */
  error: { id: string; message: string } | null
  run: (id: string, action: () => Promise<unknown>) => Promise<void>
}

export function useRowAction(): RowActionState {
  const [pending, setPending] = useState<string | null>(null)
  const [error, setError] = useState<{ id: string; message: string } | null>(null)

  async function run(id: string, action: () => Promise<unknown>) {
    if (pending !== null) return
    setPending(id)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError({ id, message: e instanceof Error && e.message ? e.message : 'Something went wrong. Try again.' })
    } finally {
      setPending(null)
    }
  }

  return { pending, error, run }
}
