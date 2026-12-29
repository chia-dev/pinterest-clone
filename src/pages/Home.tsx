import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { PinFeed } from '../components/Pins'
import { Empty } from '../components/ui'
import { followingPins, freshPins, popularTags } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useTitle } from '../lib/title'

export function Home() {
  useTitle()
  const { userId } = useAuth()
  const [params] = useSearchParams()
  const following = !!userId && params.get('show') === 'following'
  const { data: tags = [] } = useQuery({ queryKey: ['tags'], queryFn: popularTags, staleTime: 300_000 })

  return (
    <>
      {!userId && (
        <section className="hero pinked">
          <h1>Keep the scraps worth keeping</h1>
          <p>Save pictures and videos you love, sort them into boards, and see what other people collect.</p>
          <Link className="btn big" to="/sign-up">Start a board</Link>
        </section>
      )}
      <div className="page">
        <div className="feed-bar">
          {userId && (
            <nav className="tabs" aria-label="Feed">
              <Link to="/" aria-current={following ? undefined : 'page'}>Fresh</Link>
              <Link to="/?show=following" aria-current={following ? 'page' : undefined}>Following</Link>
            </nav>
          )}
          {!following && tags.length > 0 && (
            <ul className="tags" aria-label="Popular tags">
              {tags.map((t) => <li key={t.tag}><Link to={`/search?q=${encodeURIComponent(t.tag)}`}>{t.tag}</Link></li>)}
            </ul>
          )}
        </div>
        {following ? (
          <PinFeed id={['pins', 'following']} load={followingPins} empty={
            <Empty title="Nothing from people you follow yet">
              <p>Follow someone from their profile and their new pins show up here.</p>
              <Link className="btn" to="/">Browse fresh pins</Link>
            </Empty>
          } />
        ) : (
          <PinFeed id={['pins', 'fresh']} load={(p) => freshPins(p)} empty={
            <Empty title="No pins yet">
              <p>Add a picture or video and it will be the first thing people see here.</p>
              <Link className="btn" to="/create">Add the first pin</Link>
            </Empty>
          } />
        )}
      </div>
    </>
  )
}
