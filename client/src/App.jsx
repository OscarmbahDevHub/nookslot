import { Link, Route, Routes, useNavigate } from 'react-router-dom'
import Logo from './components/Logo'
import Home from './pages/Home'
import BusinessPage from './pages/BusinessPage'
import BookingPage from './pages/BookingPage'
import PaymentComplete from './pages/PaymentComplete'
import AuthPage from './pages/AuthPage'
import Dashboard from './pages/Dashboard'
import { useAuth } from './auth-context'
import './auth.css'

export default function App() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  function handleLogout() {
    logout()
    navigate('/')
  }

  return (
    <>
      <header className="site-header">
        <div className="container">
          <Link to="/">
            <Logo />
          </Link>
          <nav className="nav-links">
            {user ? (
              <>
                <Link to="/dashboard">Dashboard</Link>
                <button type="button" className="link-button" onClick={handleLogout}>
                  Log out
                </button>
              </>
            ) : (
              <Link to="/login">Log in</Link>
            )}
          </nav>
        </div>
      </header>
      <main className="container">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/b/:slug" element={<BusinessPage />} />
          <Route path="/b/:slug/book/:serviceId" element={<BookingPage />} />
          <Route path="/payment/complete" element={<PaymentComplete />} />
          <Route path="/login" element={<AuthPage />} />
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="*" element={<p className="page muted">Page not found.</p>} />
        </Routes>
      </main>
    </>
  )
}