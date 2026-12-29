import { useQuery } from '@tanstack/react-query'
import { Bell, Download, House, LogOut, Plus, Search, Settings, UserRound } from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from 'react'
import { Link, Navigate, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { unreadCount } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useInstall } from '../lib/install'
import { supabase } from '../lib/supabase'
import { SaveProvider } from './SaveDialog'
import { Avatar, Loading, Modal } from './ui'

function useOnline() {
  return useSyncExternalStore(
    (l) => {
      addEventListener('online', l); addEventListener('offline', l)
      return () => { removeEventListener('online', l); removeEventListener('offline', l) }
    },
    () => navigator.onLine,
  )
}

function SearchBox() {
  const [params] = useSearchParams()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const current = pathname === '/search' ? (params.get('q') ?? '') : ''
  const [text, setText] = useState(current)
  useEffect(() => setText(current), [current])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (text.trim()) navigate(`/search?q=${encodeURIComponent(text.trim())}`)
    ;(document.activeElement as HTMLElement | null)?.blur()
  }
  return (
    <form className="search" role="search" onSubmit={submit}>
      <Search size={18} aria-hidden="true" />
      <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search pins and people" aria-label="Search pins and people" enterKeyHint="search" maxLength={100} />
    </form>
  )
}

function AccountMenu({ onInstall }: { onInstall: (() => void) | null }) {
  const { me } = useAuth()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const away = (e: Event) => !box.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    addEventListener('pointerdown', away); addEventListener('keydown', esc)
    return () => { removeEventListener('pointerdown', away); removeEventListener('keydown', esc) }
  }, [open])
  if (!me) return <span className="avatar" style={{ width: 36, height: 36 }} />
  return (
    <div className="account" ref={box}>
      <button className="account-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-label="Your account"><Avatar person={me} /></button>
      {open && (
        <div className="menu">
          <Link to={`/u/${me.username}`}><UserRound size={18} /> Your boards and pins</Link>
          <Link to="/settings"><Settings size={18} /> Settings</Link>
          {onInstall && <button onClick={() => { setOpen(false); onInstall() }}><Download size={18} /> Install the app</button>}
          <button onClick={() => supabase.auth.signOut()}><LogOut size={18} /> Sign out</button>
        </div>
      )}
    </div>
  )
}

export function Layout() {
  const { userId, me, ready, recovering } = useAuth()
  const { pathname } = useLocation()
  const online = useOnline()
  const { way, install } = useInstall()
  const [iosHelp, setIosHelp] = useState(false)
  const { data: unread = 0 } = useQuery({
    queryKey: ['unread', userId], queryFn: unreadCount, enabled: !!userId, refetchInterval: 60_000,
  })
  const onInstall = way === 'prompt' ? install : way === 'ios' ? () => setIosHelp(true) : null
  if (recovering && pathname !== '/reset-password') return <Navigate to="/reset-password" replace />

  const bell = (
    <>
      <span className="bell"><Bell size={22} />{unread > 0 && <b>{unread > 9 ? '9+' : unread}</b>}</span>
      <span className="visually-hidden">{unread > 0 ? `, ${unread} new` : ''}</span>
    </>
  )

  return (
    <SaveProvider>
      <a className="skip" href="#main">Skip to content</a>
      <header className="top">
        <div className="top-in">
          <Link to="/" className="wordmark" aria-label="Oddment home">Oddment</Link>
          <SearchBox />
          {!ready ? null : userId ? (
            <nav className="top-nav" aria-label="Main">
              <Link className="btn pink only-wide" to="/create"><Plus size={18} /> Add pin</Link>
              <NavLink className="round only-wide" to="/activity" aria-label="Activity">{bell}</NavLink>
              <AccountMenu onInstall={onInstall} />
            </nav>
          ) : (
            <nav className="top-nav" aria-label="Main">
              {onInstall && <button className="round" onClick={onInstall} aria-label="Install the app"><Download size={22} /></button>}
              <Link className="btn ghost only-wide" to="/sign-in">Sign in</Link>
              <Link className="btn pink" to="/sign-up">Join</Link>
            </nav>
          )}
        </div>
      </header>
      {!online && <p className="offline" role="status">You’re offline. Pictures you’ve already seen may still show.</p>}
      <main id="main" tabIndex={-1}>{ready ? <Outlet /> : <Loading />}</main>
      {userId && (
        <nav className="tabs-bottom" aria-label="Main, bottom">
          <NavLink to="/" end><House size={22} />Home</NavLink>
          <NavLink to="/create"><Plus size={22} />Add pin</NavLink>
          <NavLink to="/activity">{bell}Activity</NavLink>
          <NavLink to={me ? `/u/${me.username}` : '/settings'}><UserRound size={22} />You</NavLink>
        </nav>
      )}
      {iosHelp && (
        <Modal title="Install Oddment" onClose={() => setIosHelp(false)}>
          <p>Open this page in Safari, tap the Share button, then choose “Add to Home Screen”.</p>
        </Modal>
      )}
      <ScrollRestoration getKey={(l) => (l.pathname === '/' ? l.pathname + l.search : l.key)} />
    </SaveProvider>
  )
}

export function MembersOnly({ why }: { why: string }) {
  const { userId } = useAuth()
  const { pathname } = useLocation()
  return userId ? <Outlet /> : <Navigate to="/sign-in" replace state={{ from: pathname, why }} />
}
