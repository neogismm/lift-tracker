// Owned by T1: when Firebase is in use, show a Google sign-in screen until signed in.
import type { ReactNode } from 'react'

export function AuthGate({ children }: { children: ReactNode }) {
  return <>{children}</>
}
