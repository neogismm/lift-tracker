import { useAppUpdate } from '.'

/** Full-screen "Updating…" while a launch waits for a new version or the page reloads into one. */
export function UpdateOverlay() {
  const { updating } = useAppUpdate()
  if (!updating) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="pt-safe pb-safe fixed inset-0 z-[100] flex animate-fade-in flex-col items-center justify-center gap-4 bg-bg px-6 text-center"
    >
      <img src="/icon.svg" alt="" className="h-14 w-14" />
      <span aria-hidden className="h-5 w-5 animate-spin rounded-full border-2 border-border border-t-accent" />
      <p className="text-sm text-muted">Updating to the latest version…</p>
    </div>
  )
}
