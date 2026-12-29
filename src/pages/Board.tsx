import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { BoardForm } from '../components/BoardForm'
import { PinFeed } from '../components/Pins'
import { Avatar, Confirm, Empty, Loading, Modal, Problem, useToast } from '../components/ui'
import { boardPins, deleteBoard, explain, getBoard, updateBoard } from '../lib/api'
import { useAuth } from '../lib/auth'
import { count } from '../lib/time'
import { useTitle } from '../lib/title'
import { NotFound } from './NotFound'
import { isId } from './Pin'

export function BoardPage() {
  const { id } = useParams()
  const { userId, me } = useAuth()
  const client = useQueryClient()
  const navigate = useNavigate()
  const toast = useToast()
  const [open, setOpen] = useState<'edit' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)
  const q = useQuery({ queryKey: ['board', id], queryFn: () => getBoard(id!), enabled: isId(id) })
  useTitle(q.data?.name)
  if (!isId(id) || q.data === null) return <NotFound what="board" />
  if (q.isPending) return <Loading />
  if (q.isError) return <Problem message={explain(q.error)} retry={() => q.refetch()} />
  const board = q.data!
  const mine = board.owner_id === userId

  async function remove() {
    setBusy(true)
    try {
      await deleteBoard(board.id)
      navigate(me ? `/u/${me.username}` : '/', { replace: true })
      client.removeQueries({ queryKey: ['board', board.id] })
      client.invalidateQueries()
      toast('Board deleted')
    } catch (e) { toast(explain(e)); setBusy(false); setOpen(null) }
  }

  return (
    <div className="page">
      <header className="board-head">
        <h1>{board.name}</h1>
        {board.description && <p className="prose">{board.description}</p>}
        <div className="row">
          <Link className="pin-by" to={`/u/${board.owner.username}`}><Avatar person={board.owner} size={28} />{board.owner.display_name}</Link>
          <span className="muted">{count(board.pin_count, 'pin')}</span>
          {board.is_secret && <span className="secret"><Lock size={15} /> Only you can see this</span>}
          {mine && <button className="round light" onClick={() => setOpen('edit')} aria-label="Edit board"><Pencil size={18} /></button>}
          {mine && <button className="round light" onClick={() => setOpen('delete')} aria-label="Delete board"><Trash2 size={18} /></button>}
        </div>
      </header>
      <PinFeed id={['board', id, 'pins']} load={(p) => boardPins(id, p)} empty={
        <Empty title="This board is empty">{mine && <><p>Save pins you like, or add your own.</p><Link className="btn" to="/">Browse fresh pins</Link></>}</Empty>
      } />
      {open === 'edit' && <Modal title="Edit board" onClose={() => setOpen(null)}><BoardForm start={board} action="Save changes" onSave={async (b) => {
        await updateBoard(board.id, b)
        client.invalidateQueries({ queryKey: ['boards'] })
        await client.invalidateQueries({ queryKey: ['board', id] })
        setOpen(null)
        toast('Changes saved')
      }} /></Modal>}
      {open === 'delete' && <Confirm title="Delete this board?" body="The pins stay on Oddment, but this collection of them is gone for good." action="Delete board" busy={busy} onYes={remove} onClose={() => setOpen(null)} />}
    </div>
  )
}
