import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { supabase } from './supabaseClient'
import Logo from './Logo'

// Two separate pages: #/login and #/register (the address bar shows which one you are on)
type Page = 'login' | 'register'
const pageFromHash = (): Page => (window.location.hash === '#/register' ? 'register' : 'login')

export default function AuthForm() {
  const [page, setPage] = useState<Page>(pageFromHash())

  useEffect(() => {
    const onHash = () => setPage(pageFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  return page === 'register' ? <RegisterPage /> : <LoginPage />
}

// read what is typed straight from the form, so browser autofill always counts
function readForm(e: FormEvent<HTMLFormElement>) {
  e.preventDefault()
  const f = new FormData(e.currentTarget)
  return {
    email: String(f.get('email') ?? '').trim(),
    password: String(f.get('password') ?? ''),
    confirm: String(f.get('confirm') ?? ''),
  }
}

function hasInvite() {
  try {
    const v = JSON.parse(localStorage.getItem('trabuddies.pendingJoin') ?? 'null')
    return !!v && Date.now() - v.at < 24 * 3600 * 1000
  } catch {
    return false
  }
}

function Header({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <>
      <div className="auth-logo">
        <Logo size={52} />
      </div>
      <h2>{title}</h2>
      <p className="muted">{subtitle}</p>
      {hasInvite() && (
        <p className="ok-note invite-note">
          You have a trip invite waiting. Sign in or create an account and you will join it.
        </p>
      )}
    </>
  )
}

function LoginPage() {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    const { email, password } = readForm(e)
    if (!email || !password) return setMessage('Please enter your email and password.')
    setBusy(true)
    setMessage('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) {
      setMessage(
        /invalid login/i.test(error.message)
          ? 'Wrong email or password. If you are new, create an account first.'
          : /not confirmed/i.test(error.message)
            ? 'Please confirm your email first. Check your inbox for the link.'
            : error.message,
      )
    }
    // on success the app notices the new session by itself
  }

  return (
    <form className="card auth-card" onSubmit={submit} noValidate>
      <Header title="Sign in" subtitle="Welcome back. Pick up where your trip left off." />
      <input name="email" type="email" placeholder="Email" autoComplete="email" inputMode="email" />
      <input
        name="password"
        type="password"
        placeholder="Password"
        autoComplete="current-password"
      />
      <button type="submit" disabled={busy}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>
      {message && <p className="warn">{message}</p>}
      <p className="auth-switch">
        New to TraBuddies? <a href="#/register">Create an account</a>
      </p>
    </form>
  )
}

function RegisterPage() {
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState('')

  async function submit(e: FormEvent<HTMLFormElement>) {
    const { email, password, confirm } = readForm(e)
    if (!email || !password || !confirm) return setMessage('Please fill in every box.')
    if (!/^\S+@\S+\.\S+$/.test(email)) return setMessage('That email does not look right.')
    if (password.length < 6) return setMessage('Your password needs at least 6 characters.')
    if (password !== confirm) return setMessage('The two passwords are not the same.')

    setBusy(true)
    setMessage('')
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: window.location.origin },
    })
    setBusy(false)
    if (error) return setMessage(error.message)
    // when an address is already registered, Supabase answers with no identities
    if (data.user && data.user.identities?.length === 0) {
      return setMessage('This email already has an account. Please sign in instead.')
    }
    if (!data.session) setSentTo(email) // email confirmation is switched on in Supabase
    // otherwise you are signed in and the app opens by itself
  }

  if (sentTo) {
    return (
      <div className="card auth-card">
        <Header title="Check your email" subtitle="One last step before you can sign in." />
        <p className="ok-note">We sent a confirmation link to {sentTo}.</p>
        <p className="muted">Open the email, tap the link, then come back and sign in.</p>
        <a className="auth-btn" href="#/login">
          Go to sign in
        </a>
      </div>
    )
  }

  return (
    <form className="card auth-card" onSubmit={submit} noValidate>
      <Header title="Create account" subtitle="Split trip bills with your friends in a minute." />
      <input name="email" type="email" placeholder="Email" autoComplete="email" inputMode="email" />
      <input
        name="password"
        type="password"
        placeholder="Password (at least 6 characters)"
        autoComplete="new-password"
      />
      <input
        name="confirm"
        type="password"
        placeholder="Type the password again"
        autoComplete="new-password"
      />
      <button type="submit" disabled={busy}>
        {busy ? 'Creating…' : 'Create account'}
      </button>
      {message && <p className="warn">{message}</p>}
      <p className="auth-switch">
        Already have an account? <a href="#/login">Sign in</a>
      </p>
    </form>
  )
}
