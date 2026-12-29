import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, ExternalLink, Heart, Pencil, Share2, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { PinGrid } from '../components/Pins'
import { useSaveDialog } from '../components/SaveDialog'
import { Avatar, Confirm, Loading, Problem, useToast } from '../components/ui'
import { addComment, commentsOn, deleteComment, deletePin, explain, getPin, isLiked, relatedPins, setLiked } from '../lib/api'
import { useAuth, useMySaves } from '../lib/auth'
import { downloadUrl, mediaUrl } from '../lib/supabase'
import { ago, count } from '../lib/time'
import { useTitle } from '../lib/title'
import type { Pin } from '../lib/types'
import { NotFound } from './NotFound'

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
export const isId = (id?: string): id is string => !!id && UUID.test(id)

export function PinPage() {
  const { id } = useParams()
  const pin = useQuery({ queryKey: ['pin', id], queryFn: () => getPin(id!), enabled: isId(id) })
  useTitle(pin.data?.title)
  if (!isId(id) || pin.data === null) return <NotFound what="pin" />
  if (pin.isPending) return <Loading />
  if (pin.isError) return <Problem message={explain(pin.error)} retry={() => pin.refetch()} />
  return <PinView key={pin.data!.id} pin={pin.data!} />
}

function PinView({ pin }: { pin: Pin }) {
  const { userId } = useAuth()
  const client = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()
  const save = useSaveDialog()
  const { data: saves } = useMySaves()
  const { data: liked = false } = useQuery({ queryKey: ['liked', userId, pin.id], queryFn: () => isLiked(pin.id), enabled: !!userId })
  const { data: related = [] } = useQuery({ queryKey: ['related', pin.id], queryFn: () => relatedPins(pin.id) })
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const mine = pin.author_id === userId
  const saved = !!saves?.has(pin.id)

  async function like() {
    if (!userId) return navigate('/sign-up', { state: { from: `/pin/${pin.id}`, why: 'Create an account to like pins.' } })
    setBusy(true)
    try {
      await setLiked(pin.id, !liked)
      client.setQueryData(['liked', userId, pin.id], !liked)
      await client.invalidateQueries({ queryKey: ['pin', pin.id] })
    } catch (e) { toast(explain(e)) }
    setBusy(false)
  }

  async function share() {
    const url = `${location.origin}/pin/${pin.id}`
    try {
      if (navigator.share) await navigator.share({ title: pin.title, url })
      else { await navigator.clipboard.writeText(url); toast('Link copied') }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('The link couldn’t be shared. Copy it from the address bar.')
    }
  }

  async function remove() {
    setBusy(true)
    try {
      await deletePin(pin)
      client.removeQueries({ queryKey: ['pins'] }) // so the feed can't flash the deleted pin
      navigate('/', { replace: true })
      client.removeQueries({ queryKey: ['pin', pin.id] })
      client.invalidateQueries()
      toast('Pin deleted')
    } catch (e) { toast(explain(e)); setBusy(false); setAsking(false) }
  }

  return (
    <div className="page">
      <article className="detail">
        <div className="detail-media pinked" style={{ background: pin.color, maxWidth: `calc(82vh * ${pin.width / pin.height})` }}>
          {pin.media_type === 'video' ? (
            <video src={mediaUrl(pin.media_path)} poster={pin.poster_path ? mediaUrl(pin.poster_path) : undefined} controls playsInline loop preload="metadata" style={{ aspectRatio: `${pin.width} / ${pin.height}` }} aria-label={pin.title} />
          ) : (
            <img src={mediaUrl(pin.media_path)} alt={pin.title} width={pin.width} height={pin.height} crossOrigin="anonymous" />
          )}
        </div>
        <div className="detail-info">
          <div className="detail-actions">
            <button className="round light" onClick={like} disabled={busy} aria-pressed={liked} aria-label="Like"><Heart size={21} fill={liked ? 'currentColor' : 'none'} /></button>
            <button className="round light" onClick={share} aria-label="Share"><Share2 size={20} /></button>
            <a className="round light" href={downloadUrl(pin.media_path)} aria-label="Download"><Download size={20} /></a>
            {mine && <Link className="round light" to={`/pin/${pin.id}/edit`} aria-label="Edit pin"><Pencil size={19} /></Link>}
            {mine && <button className="round light" onClick={() => setAsking(true)} aria-label="Delete pin"><Trash2 size={19} /></button>}
            <button className={saved ? 'btn saved' : 'btn'} onClick={() => save(pin)}>{saved ? 'Saved' : 'Save'}</button>
          </div>
          <h1>{pin.title}</h1>
          {pin.link_url && <a className="source" href={pin.link_url} target="_blank" rel="noopener noreferrer nofollow ugc"><ExternalLink size={17} />{new URL(pin.link_url).hostname.replace(/^www\./, '')}</a>}
          {pin.description && <p className="prose">{pin.description}</p>}
          {pin.tags.length > 0 && <ul className="tags">{pin.tags.map((t) => <li key={t}><Link to={`/search?q=${encodeURIComponent(t)}`}>{t}</Link></li>)}</ul>}
          <Link className="byline" to={`/u/${pin.author.username}`}><Avatar person={pin.author} size={44} /><span><b>{pin.author.display_name}</b>Added {ago(pin.created_at)}</span></Link>
          <p className="muted">{count(pin.save_count, 'save')}, {count(pin.like_count, 'like')}</p>
          <Comments pin={pin} />
        </div>
      </article>
      {related.length > 0 && <section><h2 className="section-title">More like this</h2><PinGrid pins={related} /></section>}
      {asking && <Confirm title="Delete this pin?" body="It disappears from everyone’s boards, along with its comments. You can’t undo this." action="Delete pin" busy={busy} onYes={remove} onClose={() => setAsking(false)} />}
    </div>
  )
}

function Comments({ pin }: { pin: Pin }) {
  const { userId } = useAuth()
  const client = useQueryClient()
  const toast = useToast()
  const list = useQuery({ queryKey: ['comments', pin.id], queryFn: () => commentsOn(pin.id) })
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(work: () => Promise<unknown>) {
    setBusy(true)
    try {
      await work()
      await client.invalidateQueries({ queryKey: ['comments', pin.id] })
      client.invalidateQueries({ queryKey: ['pin', pin.id] })
    } catch (e) { toast(explain(e)) }
    setBusy(false)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (body.trim()) run(async () => { await addComment(pin.id, body.trim()); setBody('') })
  }

  return (
    <section className="comments">
      <h2>Comments</h2>
      {list.isError && <p className="error">{explain(list.error)}</p>}
      {list.data?.length === 0 && <p className="muted">No comments yet.</p>}
      <ul>
        {list.data?.map((c) => (
          <li key={c.id}>
            <Link to={`/u/${c.author.username}`} aria-hidden="true" tabIndex={-1}><Avatar person={c.author} size={32} /></Link>
            <div>
              <p><Link to={`/u/${c.author.username}`}><b>{c.author.display_name}</b></Link> <span>{c.body}</span></p>
              <small>{ago(c.created_at)}{(c.author_id === userId || pin.author_id === userId) && userId && <button onClick={() => run(() => deleteComment(c.id))} disabled={busy}>Delete</button>}</small>
            </div>
          </li>
        ))}
      </ul>
      {userId ? (
        <form onSubmit={submit}>
          <input value={body} onChange={(e) => setBody(e.target.value)} placeholder="Add a comment" aria-label="Add a comment" maxLength={500} />
          <button className="btn" disabled={busy || !body.trim()}>Post</button>
        </form>
      ) : (
        <p><Link to="/sign-in" state={{ from: `/pin/${pin.id}` }}>Sign in</Link> to comment.</p>
      )}
    </section>
  )
}
