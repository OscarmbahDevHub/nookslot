import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '../receipt.css'

const naira = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 0,
})

function formatWhen(iso, timeZone) {
  return new Date(iso).toLocaleString('en-GB', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export default function PaymentComplete() {
  const [params] = useSearchParams()
  const reference = params.get('reference') || params.get('trxref')
  const [state, setState] = useState({ reference: '', data: null, error: '' })

  useEffect(() => {
    if (!reference) return
    let cancelled = false

    async function load() {
      try {
        const response = await fetch(
          `/api/payments/verify?reference=${encodeURIComponent(reference)}`
        )
        const body = await response.json()
        if (!response.ok && !body.payment) {
          throw new Error(body.error || 'We could not check your payment.')
        }
        if (!cancelled) setState({ reference, data: body, error: '' })
      } catch (err) {
        if (!cancelled) setState({ reference, data: null, error: err.message })
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [reference])

  if (!reference) {
    return <p className="page error">No payment reference found.</p>
  }
  if (state.reference !== reference) {
    return <p className="page muted">Checking your payment...</p>
  }
  if (state.error) {
    return <p className="page error">{state.error}</p>
  }

  const { data } = state

  if (data.payment === 'success' && data.error) {
    return (
      <section className="page">
        <div className="notice">
          <strong>Payment received, but there is a problem.</strong>
          <p>
            Someone else took that time just before your payment finished. Please
            contact the business to get your deposit refunded.
          </p>
        </div>
      </section>
    )
  }

  if (data.payment !== 'success' || !data.booking) {
    return (
      <section className="page">
        <div className="notice">
          <strong>Your payment was not completed.</strong>
          <p>You have not been charged. Please go back and try again.</p>
        </div>
        <p>
          <Link to="/">Back to home</Link>
        </p>
      </section>
    )
  }

  const booking = data.booking

  return (
    <section className="page">
      <div className="receipt">
        <div className="receipt-check">&#10003;</div>
        <h1>Booking confirmed</h1>
        <p className="muted">
          Thank you, {booking.customer_name}. Your deposit was paid and your time is
          reserved.
        </p>

        <div className="receipt-rows">
          <div className="receipt-row">
            <span>Business</span>
            <span>{booking.business_name}</span>
          </div>
          <div className="receipt-row">
            <span>Service</span>
            <span>{booking.service_name}</span>
          </div>
          <div className="receipt-row">
            <span>When</span>
            <span>{formatWhen(booking.starts_at, booking.timezone)}</span>
          </div>
          <div className="receipt-row">
            <span>Deposit paid</span>
            <span>{naira.format(booking.paid_naira)}</span>
          </div>
          <div className="receipt-row">
            <span>Balance due at the venue</span>
            <span>{naira.format(booking.balance_naira)}</span>
          </div>
          <div className="receipt-row">
            <span>Reference</span>
            <span>{booking.reference}</span>
          </div>
        </div>

        <div className="receipt-actions">
          <button className="btn" type="button" onClick={() => window.print()}>
            Print receipt
          </button>
          <Link className="btn btn-outline" to={`/b/${booking.business_slug}`}>
            Back to {booking.business_name}
          </Link>
        </div>
      </div>
    </section>
  )
}