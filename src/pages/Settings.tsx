import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar, Loading, useToast } from '../components/ui'
import { explain, updateProfile } from '../lib/api'
import { useAuth } from '../lib/auth'
import { uploadAvatar } from '../lib/media'
import { useTitle } from '../lib/title'
import type { Profile } from '../lib/types'

export function SettingsPage() {
  useTitle('Settings')
  const { me } = useAuth()
  return me ? <SettingsForm me={me} key={me.id} /> : <Loading />
}

function SettingsForm({ me }: { me: Profile }) {
  const { email } = useAuth()
  const [name, setName] = useState(me.display_name)
  const [username, setUsername] = useState(me.username)
  const [bio, setBio] = useState(me.bio)
  const [website, setWebsite] = useState(me.website ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const client = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()

  async function picture(file?: File) {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      const { path, dropPrevious } = await uploadAvatar(me.id, file, me.avatar_path)
      await updateProfile(me.id, { avatar_path: path })
      await dropPrevious()
      await client.invalidateQueries()
      toast('Picture updated')
    } catch (e) { setError(explain(e)) }
    setBusy(false)
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const site = website.trim()
      const url = site && !/^https?:\/\//i.test(site) ? `https://${site}` : site
      if (url && !URL.canParse(url)) throw new Error('That website address doesn’t look right.')
      await updateProfile(me.id, { display_name: name.trim(), username, bio: bio.trim(), website: url || null })
      await client.invalidateQueries()
      navigate(`/u/${username}`)
      toast('Changes saved')
    } catch (e) { setError(explain(e)); setBusy(false) }
  }

  return (
    <div className="page narrow">
      <h1 className="page-title">Settings</h1>
      <div className="row avatar-row">
        <Avatar person={me} size={80} />
        <input ref={picker} type="file" accept="image/*" className="visually-hidden" tabIndex={-1} aria-label="Profile picture" onChange={(e) => { picture(e.target.files?.[0]); e.target.value = '' }} />
        <button className="btn quiet" onClick={() => picker.current?.click()} disabled={busy}>Change picture</button>
      </div>
      <form className="form" onSubmit={submit}>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required pattern=".*\S.*" maxLength={60} autoComplete="name" /></label>
        <label>Username<input value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} required pattern="[a-z0-9_]{3,24}" title="3 to 24 letters, numbers or underscores" autoCapitalize="none" autoComplete="username" /><small>3 to 24 letters, numbers or underscores.</small></label>
        <label>About you<textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} maxLength={300} /></label>
        <label>Website<input value={website} onChange={(e) => setWebsite(e.target.value)} inputMode="url" autoCapitalize="none" maxLength={290} /></label>
        <p className="muted">Signed in as {email}. Your email is never shown to other people.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn" disabled={busy}>Save changes</button>
      </form>
    </div>
  )
}
