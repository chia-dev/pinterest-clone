import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useToast } from '../components/ui'
import { explain } from '../lib/api'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { useTitle } from '../lib/title'

type From = { from?: string; why?: string } | null

function Card({ title, why, children }: { title: string; why?: string; children: ReactNode }) {
  useTitle(title)
  return <div className="account-card"><h1>{title}</h1>{why && <p>{why}</p>}{children}</div>
}

function useSubmit(work: () => Promise<void>) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try { await work() } catch (e) { setError(explain(e)) }
    setBusy(false)
  }
  return { submit, busy, problem: error && <p className="error" role="alert">{error}</p> }
}

export function SignIn() {
  const { userId } = useAuth()
  const state = useLocation().state as From
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const { submit, busy, problem } = useSubmit(async () => {
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) throw error
  })
  if (userId) return <Navigate to={state?.from ?? '/'} replace />
  return (
    <Card title="Sign in" why={state?.why}>
      <form className="form" onSubmit={submit}>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" /></label>
        {problem}
        <button className="btn big" disabled={busy}>Sign in</button>
      </form>
      <p><Link to="/forgot-password">Forgot your password?</Link></p>
      <p>New here? <Link to="/sign-up" state={state}>Create an account</Link></p>
    </Card>
  )
}

export function SignUp() {
  const { userId } = useAuth()
  const state = useLocation().state as From
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [sent, setSent] = useState(false)
  const { submit, busy, problem } = useSubmit(async () => {
    const { data: taken, error: lookup } = await supabase.from('profiles').select('id').eq('username', username).maybeSingle()
    if (lookup) throw lookup
    if (taken) throw new Error('That username is taken. Choose another.')
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(), password,
      options: { data: { username, display_name: name.trim() }, emailRedirectTo: location.origin },
    })
    if (error) throw error
    if (!data.session) setSent(true)
  })
  if (userId) return <Navigate to={state?.from ?? '/'} replace />
  if (sent) return <Card title="Check your email"><p>We sent a link to <b>{email}</b>. Open it to finish creating your account.</p><p>If you already have an account with this email, <Link to="/sign-in">sign in</Link> instead.</p></Card>
  return (
    <Card title="Create an account" why={state?.why}>
      <form className="form" onSubmit={submit}>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required pattern=".*\S.*" maxLength={60} autoComplete="name" /></label>
        <label>Username<input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} required pattern="[a-z0-9_]{3,24}" title="3 to 24 letters, numbers or underscores" autoCapitalize="none" autoComplete="username" /><small>3 to 24 letters, numbers or underscores.</small></label>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" /><small>At least 8 characters.</small></label>
        {problem}
        <button className="btn big" disabled={busy}>Create account</button>
      </form>
      <p>Already have an account? <Link to="/sign-in" state={state}>Sign in</Link></p>
    </Card>
  )
}

export function ForgotPassword() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const { submit, busy, problem } = useSubmit(async () => {
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/reset-password` })
    if (error) throw error
    setSent(true)
  })
  if (sent) return <Card title="Check your email"><p>If <b>{email}</b> has an account, a link to set a new password is on its way.</p></Card>
  return (
    <Card title="Reset your password">
      <form className="form" onSubmit={submit}>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></label>
        {problem}
        <button className="btn big" disabled={busy}>Email me a link</button>
      </form>
    </Card>
  )
}

export function ResetPassword() {
  const { userId, doneRecovering } = useAuth()
  const [password, setPassword] = useState('')
  const navigate = useNavigate()
  const toast = useToast()
  const { submit, busy, problem } = useSubmit(async () => {
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw error
    doneRecovering()
    navigate('/', { replace: true })
    toast('Password changed')
  })
  if (!userId) return <Card title="This link has expired"><p><Link to="/forgot-password">Ask for a new one</Link> and open it within an hour.</p></Card>
  return (
    <Card title="Choose a new password">
      <form className="form" onSubmit={submit}>
        <label>New password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete="new-password" /><small>At least 8 characters.</small></label>
        {problem}
        <button className="btn big" disabled={busy}>Change password</button>
      </form>
    </Card>
  )
}
