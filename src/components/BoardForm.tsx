import { useState, type FormEvent } from 'react'
import { explain, type BoardDetails } from '../lib/api'

export function BoardForm({ start, action, onSave }: { start?: BoardDetails; action: string; onSave: (b: BoardDetails) => Promise<void> }) {
  const [name, setName] = useState(start?.name ?? '')
  const [description, setDescription] = useState(start?.description ?? '')
  const [secret, setSecret] = useState(start?.is_secret ?? false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onSave({ name: name.trim(), description: description.trim(), is_secret: secret })
    } catch (e) {
      const taken = (e as { code?: string }).code === '23505'
      setError(taken ? 'You already have a board with this name.' : explain(e))
      setBusy(false)
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required pattern=".*\S.*" maxLength={60} placeholder="Kitchen ideas" autoFocus /></label>
      <label>Description (optional)<textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} rows={2} /></label>
      <label className="check">
        <input type="checkbox" checked={secret} onChange={(e) => setSecret(e.target.checked)} />
        <span>Keep this board secret<small>Only you can see it. Pins you upload yourself still show in the public feed.</small></span>
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn" disabled={busy}>{action}</button>
    </form>
  )
}
