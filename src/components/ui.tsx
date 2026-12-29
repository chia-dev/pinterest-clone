import { X } from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { avatarUrl } from '../lib/supabase'
import type { Person } from '../lib/types'

export function Avatar({ person, size = 36 }: { person: Pick<Person, 'display_name' | 'avatar_path'>; size?: number }) {
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">
      {person.avatar_path ? (
        <img src={avatarUrl(person.avatar_path)} alt="" crossOrigin="anonymous" />
      ) : (
        [...person.display_name.trim()][0]?.toUpperCase()
      )}
    </span>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = ref.current!
    if (!d.open) d.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
    >
      <div className="modal-body">
        <header>
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X /></button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Confirm({ title, body, action, busy, onYes, onClose }: {
  title: string; body: string; action: string; busy?: boolean; onYes: () => void; onClose: () => void
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <p>{body}</p>
      <div className="row end">
        <button className="btn quiet" onClick={onClose}>Keep it</button>
        <button className="btn danger" onClick={onYes} disabled={busy}>{action}</button>
      </div>
    </Modal>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <h2>{title}</h2>
      {children}
    </div>
  )
}

export const Loading = () => <p className="loading" role="status">Loading…</p>

export function Problem({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="empty" role="alert">
      <h2>This didn’t load</h2>
      <p>{message}</p>
      {retry && <button className="btn" onClick={retry}>Try again</button>}
    </div>
  )
}

const ToastCtx = createContext<(text: string) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ text: string; key: number } | null>(null)
  const show = useCallback((text: string) => setToast({ text, key: Date.now() }), [])
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 4500)
    return () => clearTimeout(t)
  }, [toast])
  return (
    <ToastCtx value={show}>
      {children}
      <div className="toast-slot" role="status">{toast && <div className="toast" key={toast.key}>{toast.text}</div>}</div>
    </ToastCtx>
  )
}
