import { useEffect, useState } from 'react'
import { api } from '../api'
import '../booking.css'
import '../dashboard.css'
import '../manage.css'

// day_of_week in the database: 0 = Sunday ... 6 = Saturday
const DAYS = [
  { value: 1, label: 'Monday' },
  { value: 2, label: 'Tuesday' },
  { value: 3, label: 'Wednesday' },
  { value: 4, label: 'Thursday' },
  { value: 5, label: 'Friday' },
  { value: 6, label: 'Saturday' },
  { value: 0, label: 'Sunday' },
]

function buildRows(saved) {
  const rows = {}
  for (const day of DAYS) {
    const entry = saved.find((item) => item.day_of_week === day.value)
    rows[day.value] = entry
      ? { open: true, opens: entry.opens_at, closes: entry.closes_at }
      : { open: false, opens: '09:00', closes: '18:00' }
  }
  return rows
}

function HoursForm({ business, token, initial }) {
  const [rows, setRows] = useState(() => buildRows(initial))
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  function update(day, field, value) {
    setRows((previous) => ({
      ...previous,
      [day]: { ...previous[day], [field]: value },
    }))
  }

  async function handleSave(event) {
    event.preventDefault()
    setError('')
    setNotice('')

    const hours = []
    for (const day of DAYS) {
      const row = rows[day.value]
      if (!row.open) continue
      if (!row.opens || !row.closes || row.closes <= row.opens) {
        return setError(`${day.label}: closing time must be later than opening time.`)
      }
      hours.push({ day_of_week: day.value, opens_at: row.opens, closes_at: row.closes })
    }
    if (hours.length === 0) {
      return setError('Open at least one day, or customers will have nothing to book.')
    }

    setBusy(true)
    try {
      await api(`/api/businesses/${business.id}/working-hours`, {
        token,
        method: 'PUT',
        body: { hours },
      })
      setNotice('Opening hours saved.')
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="booking-form" onSubmit={handleSave}>
      {DAYS.map((day) => {
        const row = rows[day.value]
        return (
          <div className="hours-row" key={day.value}>
            <label className="hours-day">
              <input
                type="checkbox"
                checked={row.open}
                onChange={(event) => update(day.value, 'open', event.target.checked)}
              />
              {day.label}
            </label>

            {row.open ? (
              <>
                <input
                  className="time-input"
                  type="time"
                  aria-label={`${day.label} opens`}
                  value={row.opens}
                  onChange={(event) => update(day.value, 'opens', event.target.value)}
                />
                <span className="muted">to</span>
                <input
                  className="time-input"
                  type="time"
                  aria-label={`${day.label} closes`}
                  value={row.closes}
                  onChange={(event) => update(day.value, 'closes', event.target.value)}
                />
              </>
            ) : (
              <span className="closed-label">Closed</span>
            )}
          </div>
        )
      })}

      {error && (
        <p className="error" style={{ margin: 0 }}>
          {error}
        </p>
      )}
      {notice && <div className="notice-ok">{notice}</div>}

      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Saving...' : 'Save opening hours'}
      </button>
    </form>
  )
}

export default function HoursPanel({ business, token }) {
  const [result, setResult] = useState({ slug: '', hours: null, error: '' })

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const hours = await api(`/api/businesses/${business.slug}/working-hours`)
        if (!cancelled) setResult({ slug: business.slug, hours, error: '' })
      } catch (err) {
        if (!cancelled) setResult({ slug: business.slug, hours: null, error: err.message })
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [business.slug])

  if (result.slug !== business.slug) {
    return <p className="muted">Loading...</p>
  }
  if (result.error) {
    return <p className="error">{result.error}</p>
  }

  return (
    <>
      <div className="section-head">
        <h2>Opening hours</h2>
      </div>
      <p className="muted">
        Customers can only book times inside these hours. Times are in{' '}
        {business.timezone}.
      </p>
      <HoursForm business={business} token={token} initial={result.hours} />
    </>
  )
}