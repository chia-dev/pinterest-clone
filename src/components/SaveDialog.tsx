import { useQueryClient } from '@tanstack/react-query'
import { Check, Lock, Plus } from 'lucide-react'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { createBoard, explain, savePin, unsavePin } from '../lib/api'
import { useAuth, useMyBoards, useMySaves } from '../lib/auth'
import { mediaUrl } from '../lib/supabase'
import type { Pin } from '../lib/types'
import { BoardForm } from './BoardForm'
import { Loading, Modal, Problem, useToast } from './ui'

const Ctx = createContext<(pin: Pin) => void>(() => {})
export const useSaveDialog = () => useContext(Ctx)

export function SaveProvider({ children }: { children: ReactNode }) {
  const [pin, setPin] = useState<Pin | null>(null)
  const { userId } = useAuth()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const open = (p: Pin) =>
    userId ? setPin(p) : navigate('/sign-up', { state: { from: pathname, why: 'Create an account to save pins to your own boards.' } })
  return (
    <Ctx value={open}>
      {children}
      {pin && <SaveDialog pin={pin} onClose={() => setPin(null)} />}
    </Ctx>
  )
}

function SaveDialog({ pin, onClose }: { pin: Pin; onClose: () => void }) {
  const client = useQueryClient()
  const toast = useToast()
  const boards = useMyBoards()
  const { data: saves } = useMySaves()
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState('')
  const holding = saves?.get(pin.id) ?? []

  const refresh = () =>
    Promise.all(['boards', 'saves', 'board', 'pin'].map((k) => client.invalidateQueries({ queryKey: [k] })))

  async function toggle(id: string, name: string, on: boolean) {
    setBusy(id)
    try {
      await (on ? savePin(id, pin.id) : unsavePin(id, pin.id))
      await refresh()
      toast(on ? `Saved to ${name}` : `Removed from ${name}`)
      if (on) onClose()
    } catch (e) {
      toast(explain(e))
    }
    setBusy('')
  }

  if (adding || boards.data?.length === 0)
    return (
      <Modal title="New board" onClose={onClose}>
        <BoardForm
          action="Create board and save"
          onSave={async (b) => {
            const { id } = await createBoard(b)
            await savePin(id, pin.id)
            await refresh()
            toast(`Saved to ${b.name}`)
            onClose()
          }}
        />
      </Modal>
    )

  return (
    <Modal title="Save to a board" onClose={onClose}>
      {boards.isPending && <Loading />}
      {boards.isError && <Problem message={explain(boards.error)} retry={() => boards.refetch()} />}
      <ul className="picker">
        {boards.data?.map((b) => {
          const on = holding.includes(b.id)
          return (
            <li key={b.id}>
              <button onClick={() => toggle(b.id, b.name, !on)} disabled={!!busy || !saves} aria-pressed={on}>
                <span className="picker-swatch" style={{ background: b.covers[0]?.color }}>
                  {b.covers[0] && <img src={mediaUrl(b.covers[0].poster_path ?? b.covers[0].media_path)} alt="" crossOrigin="anonymous" />}
                </span>
                <span className="picker-name">{b.name}{b.is_secret && <Lock size={15} aria-label="Secret" />}</span>
                {on && <span className="picker-on"><Check size={18} /> Saved</span>}
              </button>
            </li>
          )
        })}
      </ul>
      {boards.data && <button className="btn quiet wide" onClick={() => setAdding(true)}><Plus size={18} /> New board</button>}
    </Modal>
  )
}
