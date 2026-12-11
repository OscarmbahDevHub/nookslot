import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import '../booking.css'

function todayString() {
  const d = new Date()
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${month}-${day}`
}

function prettyDate(dateString) {
  return new Date(`${dateString}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

export default function BookingPage() {
  const { slug, serviceId } = useParams()
  const [date, setDate] = useState(todayString())
  const [reloadCount, setReloadCount] = useState(0)
  const [result, setResult] = useState({ key: '', data: null, error: '' })
  const [selected, setSelected] = useState({ key: '', start: null })
  const [form, setForm] = useState({ name: '', email: '', phone: '' })
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')

  const key = `${slug}|${serviceId}|${date}|${reloadCount}`

  useEffect(() => {
    if (!date) return
    let cancelled = false

    async function load() {
      try {
        const response = await fetch(
          `/api/businesses/${slug}/availability?date=${date}&service_id=${serviceId}`
        )
        const body = await response.json()
        if (!response.ok) {
          throw new Error(body.error || 'Could not load times.')
        }
        if (!cancelled) setResult({ key, data: body, error: '' })
      } catch (err) {
        if (!cancelled) setResult({ key, data: null, error: err.message })
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [key, slug, serviceId, date])

  const loading = date && result.key !== key
  const data = result.key === key ? result.data : null
  const error = result.key === key ? result.error : ''
  const selectedStart = selected.key === key ? selected.start : null
  const selectedSlot = data && data.slots.find((slot) => slot.start === selectedStart)

  function updateField(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!selectedSlot) return

    setFormError('')
    setSubmitting(true)

    try {
      const bookingResponse = await fetch(`/api/businesses/${slug}/bookings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          service_id: serviceId,
          start: selectedSlot.start,
          guest_name: form.name.trim(),
          guest_email: form.email.trim(),
          guest_phone: form.phone.trim() || undefined,
        }),
      })
      const booking = await bookingResponse.json()

      if (bookingResponse.status === 409) {
        setReloadCount((count) => count + 1)
        throw new Error('Sorry, that time was just taken. Please pick another time.')
      }
      if (!bookingResponse.ok) {
        throw new Error(booking.error || 'Could not create your booking.')
      }

      const payResponse = await fetch(`/api/bookings/${booking.id}/pay`, {
        method: 'POST',
      })
      const pay = await payResponse.json()
      if (!payResponse.ok) {
        throw new Error(pay.error || 'Could not start payment.')
      }

      window.location.href = pay.authorization_url
    } catch (err) {
      setFormError(err.message)
      setSubmitting(false)
    }
  }

  return (
    <section className="page">
      <Link className="back-link" to={`/b/${slug}`}>
        &larr; Back to services
      </Link>

      <h1>{data ? data.service.name : 'Pick a time'}</h1>
      {data && <p className="muted">{data.service.duration_minutes} minutes</p>}

      <div className="date-row">
        <label htmlFor="date">Choose a date</label>
        <input
          id="date"
          className="input"
          type="date"
          min={todayString()}
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
      </div>

      {loading && <p className="muted">Loading times...</p>}
      {error && <p className="error">{error}</p>}

      {data && data.closed && (
        <p className="muted">We are closed on this day. Please pick another date.</p>
      )}

      {data && !data.closed && data.slots.length === 0 && (
        <p className="muted">No free times on this day. Please pick another date.</p>
      )}

      {data && data.slots.length > 0 && (
        <div className="slots-grid">
          {data.slots.map((slot) => (
            <button
              key={slot.start}
              type="button"
              className={`slot-btn${slot.start === selectedStart ? ' selected' : ''}`}
              onClick={() => setSelected({ key, start: slot.start })}
            >
              {slot.label}
            </button>
          ))}
        </div>
      )}

      {formError && <p className="error">{formError}</p>}

      {selectedSlot && (
        <form className="booking-form" onSubmit={handleSubmit}>
          <h2>
            {selectedSlot.label} on {prettyDate(date)}
          </h2>

          <div className="field">
            <label htmlFor="name">Your name</label>
            <input
              id="name"
              className="input"
              required
              value={form.name}
              onChange={(event) => updateField('name', event.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              className="input"
              type="email"
              required
              value={form.email}
              onChange={(event) => updateField('email', event.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="phone">Phone (optional)</label>
            <input
              id="phone"
              className="input"
              type="tel"
              value={form.phone}
              onChange={(event) => updateField('phone', event.target.value)}
            />
          </div>

          <button className="btn" type="submit" disabled={submitting}>
            {submitting ? 'Taking you to Paystack...' : 'Book and pay deposit'}
          </button>
          <p className="fine-print">
            Your time is held for 15 minutes while you pay. Payment is handled
            securely by Paystack.
          </p>
        </form>
      )}
    </section>
  )
}