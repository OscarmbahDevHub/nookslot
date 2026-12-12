import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth-context'
import BusinessPanel from '../components/BusinessPanel'
import CreateBusiness from '../components/CreateBusiness'
import '../dashboard.css'

function OwnerHome({ user, token }) {
  const { logout } = useAuth()
  const [reloadCount, setReloadCount] = useState(0)
  const [result, setResult] = useState({
    key: -1,
    businesses: null,
    error: '',
    expired: false,
  })

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const businesses = await api('/api/businesses/mine', { token })
        if (!cancelled) {
          setResult({ key: reloadCount, businesses, error: '', expired: false })
        }
      } catch (err) {
        if (!cancelled) {
          setResult({
            key: reloadCount,
            businesses: null,
            error: err.message,
            expired: err.status === 401,
          })
        }
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [reloadCount, token])

  let content
  if (result.key !== reloadCount) {
    content = <p className="muted">Loading...</p>
  } else if (result.expired) {
    content = (
      <div className="notice-warn">
        <p style={{ marginTop: 0 }}>Your session has expired. Please log in again.</p>
        <button className="btn" type="button" onClick={logout}>
          Log in again
        </button>
      </div>
    )
  } else if (result.error) {
    content = <p className="error">{result.error}</p>
  } else if (result.businesses.length === 0) {
    content = (
      <CreateBusiness token={token} onCreated={() => setReloadCount((count) => count + 1)} />
    )
  } else {
    content = <BusinessPanel business={result.businesses[0]} token={token} />
  }

  return (
    <section className="page">
      <p className="muted" style={{ margin: '0 0 8px' }}>
        Hello, {user.full_name}
      </p>
      {content}
    </section>
  )
}

export default function Dashboard() {
  const { user, token } = useAuth()

  if (!user) {
    return <Navigate to="/login" replace />
  }
  if (user.role !== 'owner') {
    return <p className="page muted">This area is for business owners.</p>
  }

  return <OwnerHome user={user} token={token} />
}