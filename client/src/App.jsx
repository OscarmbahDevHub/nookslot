import { Link, Route, Routes } from 'react-router-dom'
import Logo from './components/Logo'
import Home from './pages/Home'
import BusinessPage from './pages/BusinessPage'
import BookingPage from './pages/BookingPage'
import PaymentComplete from './pages/PaymentComplete'

export default function App() {
  return (
    <>
      <header className="site-header">
        <div className="container">
          <Link to="/">
            <Logo />
          </Link>
        </div>
      </header>
      <main className="container">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/b/:slug" element={<BusinessPage />} />
          <Route path="/b/:slug/book/:serviceId" element={<BookingPage />} />
          <Route path="/payment/complete" element={<PaymentComplete />} />
          <Route path="*" element={<p className="page muted">Page not found.</p>} />
        </Routes>
      </main>
    </>
  )
}