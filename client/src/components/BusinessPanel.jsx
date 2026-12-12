import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import '../dashboard.css'

const naira = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 0,
})

const PAYMENT_LABELS = {
  success: 'Paid',
  refunded: 'Refunded',
  initiated: 'Not paid',
  failed: 'Not paid',
  none: 'Not paid',
}

const FILTERS = [
  { value: '', label: 'All bookings' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'pending', label: 'Pending payment' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'expired', label: 'Expired' },
]

function formatWhen(iso, timeZone) {
  return new Date(iso).toLocaleString('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function cancelMessage(result) {
  if (result.refund === 'full') {
    return `Booking cancelled. ${naira.format(result.refund_naira)} will be refunded to the customer.`
  }
  if (result.refund === 'not_needed') {
    return 'Booking cancelled. No payment had been made.'
  }
  return 'Booking cancelled.'
}

export default function BusinessPanel({ business, token }) {
  const [filter, setFilter] = useState('')
  const [reloadCount, setReloadCount] = useState(0)
  const [result, setResult] = useState({ key: '', summary: null, bookings: null, error: '' })
  const [notice, setNotice] = useState('')
  const [cancellingId, setCancellingId] = useState('')

  const key = `${business.id}|${filter}|${reloadCount}`

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const query = filter ? `?status=${filter}` : ''
        const [summary, bookings] = await Promise.all([
          api(`/api/businesses/${business.id}/summary`, { token }),
          api(`/api/businesses/${business.id}/bookings${query}`, { token }),
        ])
        if (!cancelled) setResult({ key, summary, bookings, error: '' })
      } catch (err) {
        if (!cancelled) {
          setResult({ key, summary: null, bookings: null, error: err.message })
        }
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [key, business.id, filter, token])

  async function handleCancel(booking) {
    const question =
      booking.payment_status === 'success'
        ? `Cancel ${booking.customer_name}'s booking? Their deposit will be refunded in full.`
        : `Cancel ${booking.customer_name}'s booking?`
    if (!window.confirm(question)) return

    setCancellingId(booking.id)
    setNotice('')
    try {
      const response = await api(`/api/bookings/${booking.id}/cancel`, {
        token,
        method: 'POST',
      })
      setNotice(cancelMessage(response))
      setReloadCount((count) => count + 1)
    } catch (err) {
      setNotice(err.message)
    } finally {
      setCancellingId('')
    }
  }

  const loading = result.key !== key
  const { summary, bookings, error } = result

  return (
    <>
      <h1>{business.name}</h1>
      <p className="muted">
        <Link to={`/b/${business.slug}`}>View your booking page</Link>
      </p>

      {notice && <div className="notice-ok">{notice}</div>}

      {loading && <p className="muted">Loading...</p>}
      {!loading && error && <p className="error">{error}</p>}

      {!loading && summary && (
        <div className="stats">
          <div className="stat">
            <div className="stat-label">Today&apos;s revenue</div>
            <div className="stat-value">{naira.format(summary.today_revenue_naira)}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Total revenue</div>
            <div className="stat-value">{naira.format(summary.total_revenue_naira)}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Upcoming bookings</div>
            <div className="stat-value">{summary.upcoming_bookings}</div>
          </div>
          <div className="stat">
            <div className="stat-label">Awaiting payment</div>
            <div className="stat-value">{summary.pending_holds}</div>
          </div>
        </div>
      )}

      <div className="section-head">
        <h2>Bookings</h2>
        <select
          className="select"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          aria-label="Filter bookings"
        >
          {FILTERS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {!loading && bookings && bookings.length === 0 && (
        <p className="muted">No bookings here yet.</p>
      )}

      {!loading &&
        bookings &&
        bookings.map((booking) => {
          const canCancel = booking.status === 'pending' || booking.status === 'confirmed'
          return (
            <div className="card" key={booking.id}>
              <div>
                <h2>{booking.customer_name}</h2>
                <p>{booking.service_name}</p>
                <p className="muted">{formatWhen(booking.starts_at, business.timezone)}</p>
                <p className="muted small-text">
                  {booking.customer_email}
                  {booking.customer_phone ? ` · ${booking.customer_phone}` : ''}
                </p>
              </div>
              <div className="price">
                {naira.format(booking.total_naira)}
                <div className="muted small-text" style={{ fontWeight: 400 }}>
                  deposit {naira.format(booking.deposit_naira)}
                </div>
                <div className="booking-meta">
                  <span className={`badge badge-${booking.status}`}>
                    {capitalize(booking.status)}
                  </span>
                  <span className="muted small-text" style={{ fontWeight: 400 }}>
                    {PAYMENT_LABELS[booking.payment_status] || 'Not paid'}
                  </span>
                </div>
                {canCancel && (
                  <button
                    type="button"
                    className="btn btn-danger btn-small"
                    disabled={cancellingId === booking.id}
                    onClick={() => handleCancel(booking)}
                  >
                    {cancellingId === booking.id ? 'Cancelling...' : 'Cancel'}
                  </button>
                )}
              </div>
            </div>
          )
        })}
    </>
  )
}