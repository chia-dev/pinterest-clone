import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ImagePlus } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Loading, Problem, useToast } from '../components/ui'
import { createPin, explain, getPin, savePin, updatePin, type PinDetails, type PinMedia } from '../lib/api'
import { useAuth, useMyBoards } from '../lib/auth'
import { ACCEPT, discardMedia, prepare, uploadMedia, type Prepared } from '../lib/media'
import { mediaUrl } from '../lib/supabase'
import { useTitle } from '../lib/title'
import type { Pin } from '../lib/types'
import { NotFound } from './NotFound'
import { isId } from './Pin'

function readTags(text: string) {
  return [...new Set(text.split(/[,#\n]/).map((t) => t.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 30).trim()).filter(Boolean))].slice(0, 10)
}

function readLink(text: string) {
  const t = text.trim()
  if (!t) return null
  const url = /^https?:\/\//i.test(t) ? t : `https://${t}`
  if (!URL.canParse(url) || !new URL(url).hostname.includes('.')) throw new Error('That link doesn’t look right. Try something like https://example.com.')
  return new URL(url).href
}

function useDetails(pin?: Pin) {
  const [title, setTitle] = useState(pin?.title ?? '')
  const [description, setDescription] = useState(pin?.description ?? '')
  const [link, setLink] = useState(pin?.link_url ?? '')
  const [tags, setTags] = useState(pin?.tags.join(', ') ?? '')
  const read = (): PinDetails => ({ title: title.trim(), description: description.trim(), link_url: readLink(link), tags: readTags(tags) })
  const fields = (
    <>
      <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required pattern=".*\S.*" maxLength={100} /></label>
      <label>Description (optional)<textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={800} /></label>
      <label>Link (optional)<input value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" autoCapitalize="none" placeholder="Where it’s from" maxLength={1990} /></label>
      <label>Tags (optional)<input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="ceramics, blue, handmade" /><small>Separate with commas, up to 10. They help people find your pin.</small></label>
    </>
  )
  return { read, fields }
}

export function CreatePin() {
  useTitle('Add a pin')
  const { userId } = useAuth()
  const { data: boards = [] } = useMyBoards()
  const { read, fields } = useDetails()
  const [media, setMedia] = useState<Prepared | null>(null)
  const [board, setBoard] = useState('')
  const [state, setState] = useState<'idle' | 'reading' | 'publishing'>('idle')
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const client = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()

  useEffect(() => () => { if (media) URL.revokeObjectURL(media.preview) }, [media])

  async function choose(file?: File) {
    if (!file) return
    setError('')
    setState('reading')
    try { setMedia(await prepare(file)) } catch (e) { setError(explain(e)) }
    setState('idle')
  }
  const drop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    if (state === 'idle') choose(e.dataTransfer.files[0])
  }

  async function publish(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!media) return setError('Choose a picture or video first.')
    let uploaded: PinMedia | null = null
    try {
      const details = read()
      setState('publishing')
      uploaded = await uploadMedia(userId!, media)
      const { id } = await createPin({ ...details, ...uploaded })
      uploaded = null
      let note = 'Published'
      if (board) await savePin(board, id).catch(() => { note = 'Published, but it wasn’t saved to your board' })
      client.invalidateQueries()
      navigate(`/pin/${id}`, { replace: true })
      toast(note)
    } catch (e) {
      if (uploaded) discardMedia(uploaded)
      setError(explain(e))
      setState('idle')
    }
  }

  return (
    <div className="page editor">
      <h1 className="page-title">Add a pin</h1>
      <form className="form split" onSubmit={publish}>
        <div>
          <input ref={input} type="file" accept={ACCEPT} className="visually-hidden" tabIndex={-1} aria-label="Picture or video" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
          <button type="button" className={`drop${over ? ' over' : ''}${media ? ' full' : ''}`} disabled={state !== 'idle'} onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}>
            {state === 'reading' ? 'Opening your file…' : media ? (
              <>{media.kind === 'video' ? <video src={media.preview} muted autoPlay loop playsInline /> : <img src={media.preview} alt="Your picture" />}<span className="btn quiet">Choose another</span></>
            ) : (
              <><ImagePlus size={36} /><b>Choose a picture or video</b><span>Or drop one here. JPEG, PNG, WebP, GIF, AVIF, MP4, WebM or MOV, up to 50 MB.</span></>
            )}
          </button>
        </div>
        <div className="fields">
          {fields}
          <label>Save to board<select value={board} onChange={(e) => setBoard(e.target.value)}><option value="">Don’t save to a board</option>{boards.map((b) => <option key={b.id} value={b.id}>{b.name}{b.is_secret ? ' (secret)' : ''}</option>)}</select></label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn big" disabled={state !== 'idle'}>{state === 'publishing' ? 'Publishing…' : 'Publish'}</button>
          <small>Everyone can see published pins, even if you save them to a secret board.</small>
        </div>
      </form>
    </div>
  )
}

export function EditPin() {
  const { id } = useParams()
  const { userId } = useAuth()
  const pin = useQuery({ queryKey: ['pin', id], queryFn: () => getPin(id!), enabled: isId(id) })
  useTitle('Edit pin')
  if (!isId(id) || pin.data === null || (pin.data && pin.data.author_id !== userId)) return <NotFound what="pin" />
  if (pin.isPending) return <Loading />
  if (pin.isError) return <Problem message={explain(pin.error)} retry={() => pin.refetch()} />
  return <EditForm pin={pin.data!} />
}

function EditForm({ pin }: { pin: Pin }) {
  const { read, fields } = useDetails(pin)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const client = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()
  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await updatePin(pin.id, read())
      await client.invalidateQueries()
      navigate(`/pin/${pin.id}`, { replace: true })
      toast('Changes saved')
    } catch (e) { setError(explain(e)); setBusy(false) }
  }
  return (
    <div className="page editor">
      <h1 className="page-title">Edit pin</h1>
      <form className="form split" onSubmit={submit}>
        <div className="drop full still" style={{ background: pin.color }}><img src={mediaUrl(pin.poster_path ?? pin.media_path)} alt="" crossOrigin="anonymous" /></div>
        <div className="fields">
          {fields}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn big" disabled={busy}>Save changes</button>
        </div>
      </form>
    </div>
  )
}
