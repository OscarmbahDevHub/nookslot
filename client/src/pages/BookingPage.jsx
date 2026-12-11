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
  const [result, setResult] = useState({ key: '', data: null, error: '' })
  const [selected, setSelected] = useState({ key: '', start: null })

  const key = `${slug}|${serviceId}|${date}`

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

      {selectedSlot && (
        <div className="summary">
          You picked <strong>{selectedSlot.label}</strong> on{' '}
          <strong>{prettyDate(date)}</strong>.
        </div>
      )}
    </section>
  )
}