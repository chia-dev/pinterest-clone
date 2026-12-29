import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { PinFeed } from '../components/Pins'
import { Avatar, Empty } from '../components/ui'
import { popularTags, searchPeople, searchPins } from '../lib/api'
import { useTitle } from '../lib/title'

export function SearchPage() {
  const [params] = useSearchParams()
  const q = (params.get('q') ?? '').trim()
  useTitle(q || 'Search')
  const { data: people = [] } = useQuery({ queryKey: ['people', q], queryFn: () => searchPeople(q), enabled: !!q })
  const { data: tags = [] } = useQuery({ queryKey: ['tags'], queryFn: popularTags, staleTime: 300_000 })

  if (!q)
    return (
      <Empty title="What are you looking for?">
        <p>Type in the search box above{tags.length ? ', or start with a popular tag.' : '.'}</p>
        <ul className="tags centre">{tags.map((t) => <li key={t.tag}><Link to={`/search?q=${encodeURIComponent(t.tag)}`}>{t.tag}</Link></li>)}</ul>
      </Empty>
    )
  return (
    <div className="page">
      <h1 className="page-title">{q}</h1>
      {people.length > 0 && (
        <ul className="people" aria-label="People">
          {people.map((p) => (
            <li key={p.id}><Link to={`/u/${p.username}`}><Avatar person={p} size={40} /><span><b>{p.display_name}</b>@{p.username}</span></Link></li>
          ))}
        </ul>
      )}
      <PinFeed id={['pins', 'search', q]} load={(p) => searchPins(q, p)} empty={
        <Empty title="No pins match"><p>Try a shorter or more general word.</p></Empty>
      } />
    </div>
  )
}
