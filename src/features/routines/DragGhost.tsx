import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'
import type { DragState } from './usePointerReorder'

/** Floating, non-interactive copy of the item being dragged. Rendered above everything. */
export function DragGhost({ drag, children }: { drag: DragState; children: ReactNode }) {
  return createPortal(
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-50 rounded-xl border border-accent/60 bg-surface p-3 shadow-2xl shadow-black/60"
      style={{ top: drag.top, left: drag.left, width: drag.width }}
    >
      {children}
    </div>,
    document.body,
  )
}
