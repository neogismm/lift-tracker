import { NavLink, Outlet, useLocation } from 'react-router'
import { useData } from '../data/hooks'
import { paths } from '../paths'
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
  { to: paths.settings(), label: 'Settings', icon: icon('M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z') },
]

export function Layout() {
  const { ready } = useData()
  const { pathname } = useLocation()
  // The workout screen is full-screen (no bottom nav).
  const hideNav = pathname.startsWith('/workout/')

  return (
    <div className="flex min-h-dvh flex-col">
      <div className={`flex-1 ${hideNav ? '' : 'pb-20'}`}>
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
        <nav className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-border/60 bg-bg/95 backdrop-blur">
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
