import { useEffect } from 'react'

const APP = 'Lift Tracker'

/** Names the browser tab, and what a screen reader says when the screen changes. */
export function usePageTitle(title: string | undefined) {
  useEffect(() => {
    document.title = title ? `${title} · ${APP}` : APP
  }, [title])
}
