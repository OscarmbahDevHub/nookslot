import { useEffect, useState } from 'react'
import { api } from '../api'
import '../booking.css'
import '../dashboard.css'
import '../manage.css'

const naira = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 0,
})

const EMPTY_FORM = { name: '', description: '', duration: '60', price: '', deposit: '100' }

export default function ServicesPanel({ business, token }) {
  const [reloadCount, setReloadCount] = useState(0)
  const [result, setResult] = useState({ key: -1, services: null, error: '' })
  const [form, setForm] = useState(EMPTY_FORM)
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [removingId, setRemovingId] = useState('')

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const services = await api(`/api/businesses/${business.slug}/services`)
        if (!cancelled) setResult({ key: reloadCount, services, error: '' })
      } catch (err) {
        if (!cancelled) setResult({ key: reloadCount, services: null, error: err.message })
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [reloadCount, business.slug])

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setFormError('')
    setNotice('')

    const duration = Number(form.duration)
    const price = Number(form.price)
    const deposit = Number(form.deposit)

    if (!Number.isInteger(duration) || duration <= 0) {
      return setFormError('Duration must be a whole number of minutes.')
    }
    if (form.price === '' || Number.isNaN(price) || price < 0) {
      return setFormError('Enter a price in naira, such as 5000.')
    }
    if (!Number.isInteger(deposit) || deposit < 1 || deposit > 100) {
      return setFormError('Deposit must be a whole number from 1 to 100.')
    }

    setBusy(true)
    try {
      await api(`/api/businesses/${business.id}/services`, {
        token,
        method: 'POST',
        body: {
          name: form.name.trim(),
          description: form.description.trim() || undefined,
          duration_minutes: duration,
          price_naira: price,
          deposit_percent: deposit,
        },
      })
      setForm(EMPTY_FORM)
      setNotice('Service added.')
      setReloadCount((count) => count + 1)
    } catch (err) {
      setFormError(err.message)
    } finally {
      setBusy(false)
    }
  }

  async function handleRemove(service) {
    const question = `Remove "${service.name}"? Customers will no longer see it. Existing bookings stay as they are.`
    if (!window.confirm(question)) return

    setRemovingId(service.id)
    setNotice('')
    try {
      await api(`/api/services/${service.id}`, {
        token,
        method: 'PUT',
        body: { is_active: false },
      })
      setNotice('Service removed.')
      setReloadCount((count) => count + 1)
    } catch (err) {
      setNotice(err.message)
    } finally {
      setRemovingId('')
    }
  }

  const loading = result.key !== reloadCount
  const { services, error } = result

  return (
    <>
      {notice && <div className="notice-ok">{notice}</div>}

      <div className="section-head">
        <h2>Your services</h2>
      </div>

      {loading && <p className="muted">Loading...</p>}
      {!loading && error && <p className="error">{error}</p>}
      {!loading && services && services.length === 0 && (
        <p className="muted">No services yet. Add your first one below.</p>
      )}

      {!loading &&
        services &&
        services.map((service) => (
          <div className="card" key={service.id}>
            <div>
              <h2>{service.name}</h2>
              {service.description && <p className="muted">{service.description}</p>}
              <p className="muted">{service.duration_minutes} min</p>
            </div>
            <div className="price">
              {naira.format(service.price_naira)}
              <div className="muted small-text" style={{ fontWeight: 400 }}>
                {service.deposit_percent}% deposit
              </div>
              <button
                type="button"
                className="btn btn-danger btn-small"
                disabled={removingId === service.id}
                onClick={() => handleRemove(service)}
              >
                {removingId === service.id ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        ))}

      <div className="section-head">
        <h2>Add a service</h2>
      </div>

      <form className="booking-form" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="svc-name">Name</label>
          <input
            id="svc-name"
            className="input"
            required
            value={form.name}
            onChange={(event) => update('name', event.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="svc-desc">Description (optional)</label>
          <input
            id="svc-desc"
            className="input"
            value={form.description}
            onChange={(event) => update('description', event.target.value)}
          />
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="svc-duration">Duration (minutes)</label>
            <input
              id="svc-duration"
              className="input"
              type="number"
              min="5"
              step="5"
              required
              value={form.duration}
              onChange={(event) => update('duration', event.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="svc-price">Price (₦)</label>
            <input
              id="svc-price"
              className="input"
              type="number"
              min="0"
              required
              value={form.price}
              onChange={(event) => update('price', event.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="svc-deposit">Deposit (%)</label>
            <input
              id="svc-deposit"
              className="input"
              type="number"
              min="1"
              max="100"
              required
              value={form.deposit}
              onChange={(event) => update('deposit', event.target.value)}
            />
          </div>
        </div>

        {formError && (
          <p className="error" style={{ margin: 0 }}>
            {formError}
          </p>
        )}

        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Adding...' : 'Add service'}
        </button>
        <p className="fine-print">
          The deposit is the share of the price customers pay online. They pay the rest
          at your venue.
        </p>
      </form>
    </>
  )
}