import { Link } from 'react-router-dom'
import { Empty } from '../components/ui'

export function NotFound({ what = 'page' }: { what?: string }) {
  return (
    <Empty title={`This ${what} isn’t here`}>
      <p>It may have been deleted, or the link may be wrong.</p>
      <Link className="btn" to="/">Browse fresh pins</Link>
    </Empty>
  )
}

export function Crashed() {
  return (
    <Empty title="Oddment hit a problem">
      <p>Reload the page to carry on.</p>
      <button className="btn" onClick={() => location.assign('/')}>Reload</button>
    </Empty>
  )
}
