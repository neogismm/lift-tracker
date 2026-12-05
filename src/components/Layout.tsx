import { NavLink, Outlet, useLocation } from 'react-router'
import { useActiveWorkout, useData } from '../data/hooks'
import { paths } from '../paths'
import { ActiveWorkoutBar } from './ActiveWorkoutBar'
import { Spinner } from './ui'

const icon = (d: string) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d={d} />
  </svg>
)

const NAV = [
  { to: paths.home(), label: 'Today', icon: icon('M3 12l9-8 9 8M5 10v10h14V10') },
  { to: paths.history(), label: 'History', icon: icon('M12 8v4l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0z') },
  { to: paths.routines(), label: 'Routines', icon: icon('M4 6h16M4 12h16M4 18h10') },
  { to: paths.exercises(), label: 'Exercises', icon: icon('M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12') },
  { to: paths.progress(), label: 'Progress', icon: icon('M4 20V10M10 20V4M16 20v-7M22 20H2') },
]

export function Layout() {
  const { ready } = useData()
  const active = useActiveWorkout()
  const { pathname } = useLocation()
  // The workout screen is full-screen (no bottom nav).
  const hideNav = pathname.startsWith('/workout/')

  return (
    <div className="flex min-h-dvh flex-col">
      {/* Leave room for the tab bar, plus the in-progress bar when it shows above the tabs. */}
      <div className={`flex-1 ${hideNav ? '' : active ? 'pb-36' : 'pb-20'}`}>
        {ready ? (
          // Keyed by path so each screen fades in on navigation.
          <div key={pathname} className="animate-page">
            <Outlet />
          </div>
        ) : (
          <Spinner />
        )}
      </div>
      {!hideNav && (
        // Hidden while the on-screen keyboard is open, where it would float over it (data-keyboard is on <html>).
        <nav className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-border/60 bg-bg/95 backdrop-blur [html[data-keyboard=open]_&]:hidden">
          <ActiveWorkoutBar />
          <div className="mx-auto grid max-w-2xl grid-cols-5">
            {NAV.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === '/'}
                className={({ isActive }) =>
                  `group flex flex-col items-center gap-0.5 py-2 text-[11px] transition-colors duration-200 ${isActive ? 'text-accent' : 'text-muted active:text-text'}`
                }
              >
                <span className="transition-transform duration-150 group-active:scale-90">{n.icon}</span>
                {n.label}
              </NavLink>
            ))}
          </div>
        </nav>
      )}
    </div>
  )
}
