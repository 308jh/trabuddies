import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabaseClient'
import AuthForm from './AuthForm'
import Dashboard from './Dashboard'
import TripDetail from './TripDetail'
import Logo from './Logo'
import LoadingScreen from './LoadingScreen'
import { codeFromHash } from './joinCode'
import type { Trip } from './Trips'

// a trip code that arrived through a link or QR scan is remembered until you are signed in
const KEY = 'trabuddies.pendingJoin'
function savePending(code: string) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() }))
  } catch {
    /* storage can be blocked; the link still works while signed in */
  }
}
function loadPending(): string | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return v && Date.now() - v.at < 24 * 3600 * 1000 ? String(v.code) : null
  } catch {
    return null
  }
}
function clearPending() {
  try {
    localStorage.removeItem(KEY)
  } catch {
    /* ignore */
  }
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [selectedTrip, setSelectedTrip] = useState<Trip | null>(null)
  const [pendingCode, setPendingCode] = useState<string | null>(() => {
    const c = codeFromHash()
    if (c) savePending(c)
    return c ?? loadPending()
  })
  const [ready, setReady] = useState(false) // false while the loading screen should show
  const signedIn = !!session

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  // someone opened an invite link while the app was already open
  useEffect(() => {
    const onHash = () => {
      const c = codeFromHash()
      if (c) {
        savePending(c)
        setPendingCode(c)
        setSelectedTrip(null)
      }
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // the CSS uses this class to widen the page and calm the map once you are logged in
  useEffect(() => {
    document.documentElement.classList.toggle('in-app', !!session)
  }, [session])

  // the animated loading screen plays once each time you enter the app (login or reopening it)
  useEffect(() => {
    if (!signedIn) {
      setReady(false)
      return
    }
    const t = setTimeout(() => setReady(true), 2600)
    return () => clearTimeout(t)
  }, [signedIn])

  if (loading) return null
  if (!session) return <AuthForm />
  if (!ready) return <LoadingScreen />

  return (
    <div>
      <header className="app-header">
        <div className="brand">
          <Logo size={36} />
          <span>TraBuddies</span>
        </div>
        <div className="header-right">
          <span className="user-chip">{session.user.email}</span>
          <button
            className="ghost"
            onClick={() => {
              setSelectedTrip(null)
              supabase.auth.signOut()
            }}
          >
            Sign out
          </button>
        </div>
      </header>

      {selectedTrip ? (
        <TripDetail
          trip={selectedTrip}
          userId={session.user.id}
          onBack={() => setSelectedTrip(null)}
        />
      ) : (
        <Dashboard
          session={session}
          onOpen={setSelectedTrip}
          joinCode={pendingCode}
          onJoinDone={() => {
            clearPending()
            setPendingCode(null)
            if (codeFromHash()) window.location.hash = '#/'
          }}
        />
      )}
    </div>
  )
}
