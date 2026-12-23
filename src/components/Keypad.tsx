// On-screen number pad shared by the set sheet and the bodyweight sheet. Text editing lives with the
// caller (see features/workout/keypad.ts); this only renders the keys.
import type { ReactNode } from 'react'

export type KeypadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | ':' | 'del'

const DIGITS: KeypadKey[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9']

/** 3×4 grid: 1–9, then `extraKey` (or a gap), 0 and backspace. */
export function Keypad({ onKey, extraKey }: { onKey: (key: KeypadKey) => void; extraKey: KeypadKey | null }) {
  return (
    <div role="group" aria-label="Keypad" className="grid grid-cols-3 gap-1.5">
      {DIGITS.map((k) => (
        <KeyButton key={k} onClick={() => onKey(k)}>
          {k}
        </KeyButton>
      ))}
      {extraKey ? <KeyButton onClick={() => onKey(extraKey)}>{extraKey}</KeyButton> : <span aria-hidden />}
      <KeyButton onClick={() => onKey('0')}>0</KeyButton>
      <KeyButton label="Delete digit" onClick={() => onKey('del')}>
        <BackspaceIcon />
      </KeyButton>
    </div>
  )
}

function KeyButton({ label, onClick, children }: { label?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      className="flex h-12 items-center justify-center rounded-xl bg-surface-2/60 text-[1.4375rem] font-medium tabular-nums active:bg-border"
      onClick={onClick}
    >
      {children}
    </button>
  )
}

function BackspaceIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 5H9l-6 7 6 7h12a1 1 0 001-1V6a1 1 0 00-1-1z" />
      <path d="M17 9l-6 6M11 9l6 6" />
    </svg>
  )
}
