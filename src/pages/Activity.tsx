import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Avatar, Empty, Loading, Problem } from '../components/ui'
import { explain, markAllRead, notifications } from '../lib/api'
import { useAuth } from '../lib/auth'
import { mediaUrl } from '../lib/supabase'
import { ago } from '../lib/time'
import { useTitle } from '../lib/title'

const DID = { like: 'liked', save: 'saved', comment: 'commented on', follow: 'followed you' }

export function Activity() {
  useTitle('Activity')
  const { userId } = useAuth()
  const client = useQueryClient()
  const q = useQuery({ queryKey: ['activity', userId], queryFn: notifications, staleTime: 0 })
  const hasNew = !!q.data?.some((n) => !n.read_at)
  useEffect(() => {
    if (hasNew) markAllRead().then(() => client.setQueryData(['unread', userId], 0)).catch(() => {})
  }, [hasNew, client, userId])

  if (q.isPending) return <Loading />
  if (q.isError) return <Problem message={explain(q.error)} retry={() => q.refetch()} />
  if (!q.data.length)
    return <Empty title="Nothing yet"><p>When someone follows you, or likes, saves or comments on your pins, it shows up here.</p></Empty>
  return (
    <div className="page narrow">
      <h1 className="page-title">Activity</h1>
      <ul className="activity">
        {q.data.map((n) => (
          <li key={n.id} className={n.read_at ? '' : 'new'}>
            <Link to={n.pin ? `/pin/${n.pin.id}` : `/u/${n.actor.username}`}>
              <Avatar person={n.actor} size={44} />
              <span><b>{n.actor.display_name}</b> {DID[n.type]}{n.pin && ` “${n.pin.title}”`}<small>{ago(n.created_at)}</small></span>
              {n.pin && <img src={mediaUrl(n.pin.poster_path ?? n.pin.media_path)} alt="" crossOrigin="anonymous" />}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
