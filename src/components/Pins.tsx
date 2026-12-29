import { useInfiniteQuery } from '@tanstack/react-query'
import { Play } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { explain, PAGE, type PageParam } from '../lib/api'
import { useMySaves } from '../lib/auth'
import { mediaUrl } from '../lib/supabase'
import type { Pin } from '../lib/types'
import { useSaveDialog } from './SaveDialog'
import { Avatar, Loading, Problem } from './ui'

function PinCard({ pin, saved, eager }: { pin: Pin; saved: boolean; eager: boolean }) {
  const save = useSaveDialog()
  return (
    <article className="pin">
      <div className="pin-media pinked" style={{ background: pin.color, aspectRatio: `${pin.width} / ${pin.height}` }}>
        <Link to={`/pin/${pin.id}`} aria-label={pin.title}>
          <img src={mediaUrl(pin.poster_path ?? pin.media_path)} alt="" crossOrigin="anonymous" loading={eager ? 'eager' : 'lazy'} decoding="async" />
        </Link>
        {pin.media_type === 'video' && <span className="pin-video"><Play size={14} fill="currentColor" aria-hidden="true" /> Video</span>}
        <button className={saved ? 'save saved' : 'save'} onClick={() => save(pin)} aria-label={`${saved ? 'Saved' : 'Save'}: ${pin.title}`}>
          {saved ? 'Saved' : 'Save'}
        </button>
      </div>
      <h3><Link to={`/pin/${pin.id}`}>{pin.title}</Link></h3>
      <Link className="pin-by" to={`/u/${pin.author.username}`}><Avatar person={pin.author} size={20} />{pin.author.display_name}</Link>
    </article>
  )
}

const columnsFor = (width: number) => Math.max(2, Math.min(7, Math.floor(width / 236)))

export function PinGrid({ pins }: { pins: Pin[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [cols, setCols] = useState(() => columnsFor(document.documentElement.clientWidth - 32))
  const { data: saves } = useMySaves()

  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setCols(columnsFor(el.clientWidth))
    measure()
    const seen = new ResizeObserver(measure)
    seen.observe(el)
    return () => seen.disconnect()
  }, [])

  // Each pin goes to the shortest column so far, so loading more never moves earlier pins.
  const columns = useMemo(() => {
    const out = Array.from({ length: cols }, () => ({ h: 0, pins: [] as { pin: Pin; n: number }[] }))
    pins.forEach((pin, n) => {
      const c = out.reduce((a, b) => (b.h < a.h ? b : a))
      c.pins.push({ pin, n })
      c.h += Math.min(pin.height / pin.width, 2.2) + 0.28
    })
    return out
  }, [pins, cols])

  return (
    <div className="grid" ref={box} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {columns.map((c, i) => (
        <div className="col" key={i}>
          {c.pins.map(({ pin, n }) => <PinCard key={pin.id} pin={pin} saved={!!saves?.has(pin.id)} eager={n < 12} />)}
        </div>
      ))}
    </div>
  )
}

export function PinFeed({ id, load, empty }: { id: unknown[]; load: (p: PageParam) => Promise<Pin[]>; empty: ReactNode }) {
  const q = useInfiniteQuery({
    queryKey: id,
    queryFn: ({ pageParam }) => load(pageParam),
    initialPageParam: { skip: 0, before: null } as PageParam,
    getNextPageParam: (last, all): PageParam | undefined =>
      last.length < PAGE ? undefined : { skip: all.length * PAGE, before: last[last.length - 1].cursor ?? null },
  })
  const end = useRef<HTMLDivElement>(null)
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = q
  const pins = useMemo(() => [...new Map((q.data?.pages.flat() ?? []).map((p) => [p.id, p])).values()], [q.data])

  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || isFetchNextPageError) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && fetchNextPage(), { rootMargin: '900px' })
    io.observe(end.current!)
    return () => io.disconnect()
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, pins.length])

  if (q.isPending) return <Loading />
  if (q.isError && !q.data) return <Problem message={explain(q.error)} retry={() => q.refetch()} />
  if (!pins.length) return empty
  return (
    <>
      <PinGrid pins={pins} />
      <div ref={end} className="feed-end">
        {isFetchingNextPage && <Loading />}
        {isFetchNextPageError && <button className="btn quiet" onClick={() => fetchNextPage()}>Load more pins</button>}
      </div>
    </>
  )
}
