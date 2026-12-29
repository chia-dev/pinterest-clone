import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { BoardForm } from '../components/BoardForm'
import { PinFeed } from '../components/Pins'
import { Avatar, Empty, Loading, Modal, Problem, useToast } from '../components/ui'
import { boardsOf, createBoard, explain, freshPins, isFollowing, profileByName, setFollowing } from '../lib/api'
import { useAuth } from '../lib/auth'
import { mediaUrl } from '../lib/supabase'
import { count } from '../lib/time'
import { useTitle } from '../lib/title'
import type { Board, Profile } from '../lib/types'
import { NotFound } from './NotFound'

export function ProfilePage() {
  const { username = '' } = useParams()
  const q = useQuery({ queryKey: ['profile', username], queryFn: () => profileByName(username.toLowerCase()) })
  useTitle(q.data?.display_name)
  if (q.isPending) return <Loading />
  if (q.isError) return <Problem message={explain(q.error)} retry={() => q.refetch()} />
  if (!q.data) return <NotFound what="person" />
  return <ProfileView key={q.data.id} person={q.data} />
}

function BoardCard({ board }: { board: Board }) {
  return (
    <Link className="board" to={`/board/${board.id}`}>
      <div className="board-covers pinked">
        {[0, 1, 2].map((i) => {
          const c = board.covers[i]
          return <span key={i} style={{ background: c?.color }}>{c && <img src={mediaUrl(c.poster_path ?? c.media_path)} alt="" crossOrigin="anonymous" loading="lazy" />}</span>
        })}
      </div>
      <h3>{board.name}{board.is_secret && <Lock size={16} aria-label="Secret" />}</h3>
      <p>{count(board.pin_count, 'pin')}</p>
    </Link>
  )
}

function ProfileView({ person }: { person: Profile }) {
  const { userId } = useAuth()
  const mine = person.id === userId
  const client = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()
  const [params] = useSearchParams()
  const showPins = params.get('show') === 'pins'
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const boards = useQuery({ queryKey: ['boards', person.id], queryFn: () => boardsOf(person.id) })
  const { data: following = false } = useQuery({ queryKey: ['following', userId, person.id], queryFn: () => isFollowing(userId!, person.id), enabled: !!userId && !mine })

  async function follow() {
    if (!userId) return navigate('/sign-up', { state: { from: `/u/${person.username}`, why: `Create an account to follow ${person.display_name}.` } })
    setBusy(true)
    try {
      await setFollowing(userId, person.id, !following)
      client.setQueryData(['following', userId, person.id], !following)
      client.invalidateQueries({ queryKey: ['profile'] })
      client.invalidateQueries({ queryKey: ['pins', 'following'] })
    } catch (e) { toast(explain(e)) }
    setBusy(false)
  }

  return (
    <div className="page">
      <header className="profile">
        <Avatar person={person} size={104} />
        <div>
          <h1>{person.display_name}</h1>
          <p className="muted">@{person.username}</p>
          {person.bio && <p className="prose">{person.bio}</p>}
          {person.website && <a className="source" href={person.website} target="_blank" rel="noopener noreferrer nofollow ugc">{person.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a>}
          <p className="counts"><span>{count(person.follower_count, 'follower')},</span> <span>{person.following_count.toLocaleString('en')} following</span></p>
        </div>
        {mine ? <Link className="btn quiet" to="/settings">Edit profile</Link> : <button className={following ? 'btn quiet' : 'btn'} onClick={follow} disabled={busy}>{following ? 'Unfollow' : 'Follow'}</button>}
      </header>
      <div className="feed-bar">
        <nav className="tabs" aria-label="Profile">
          <Link to="?" replace aria-current={showPins ? undefined : 'page'}>Boards</Link>
          <Link to="?show=pins" replace aria-current={showPins ? 'page' : undefined}>Pins added</Link>
        </nav>
        {mine && !showPins && <button className="btn quiet" onClick={() => setAdding(true)}><Plus size={18} /> New board</button>}
      </div>
      {showPins ? (
        <PinFeed id={['pins', 'by', person.id]} load={(p) => freshPins(p, person.id)} empty={
          <Empty title={mine ? 'You haven’t added a pin yet' : 'No pins added yet'}>{mine && <Link className="btn" to="/create">Add a pin</Link>}</Empty>
        } />
      ) : boards.isPending ? <Loading /> : boards.isError ? <Problem message={explain(boards.error)} retry={() => boards.refetch()} /> : boards.data.length ? (
        <div className="boards">{boards.data.map((b) => <BoardCard key={b.id} board={b} />)}</div>
      ) : (
        <Empty title={mine ? 'You don’t have any boards yet' : 'No public boards yet'}>{mine && <><p>A board holds pins that belong together, like a room or a recipe list.</p><button className="btn" onClick={() => setAdding(true)}>Make a board</button></>}</Empty>
      )}
      {adding && <Modal title="New board" onClose={() => setAdding(false)}><BoardForm action="Create board" onSave={async (b) => {
        const { id } = await createBoard(b)
        client.invalidateQueries({ queryKey: ['boards'] })
        navigate(`/board/${id}`)
      }} /></Modal>}
    </div>
  )
}
