import { Navigate } from 'react-router-dom'
import { useAuth } from '../auth-context'

export default function Dashboard() {
  const { user } = useAuth()

  if (!user) {
    return <Navigate to="/login" replace />
  }
  if (user.role !== 'owner') {
    return <p className="page muted">This area is for business owners.</p>
  }

  return (
    <section className="page">
      <h1>Hello, {user.full_name}</h1>
      <p className="muted">Your dashboard is coming next.</p>
    </section>
  )
}