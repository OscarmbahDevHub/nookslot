import { useState } from 'react'
import { api } from '../api'
import '../booking.css'

export default function CreateBusiness({ token, onCreated }) {
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setBusy(true)

    try {
      await api('/api/businesses', {
        token,
        method: 'POST',
        body: { name: name.trim(), slug: slug.trim() || undefined },
      })
      onCreated()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div>
      <h1>Set up your business</h1>
      <p className="muted">This creates your own booking page.</p>

      <form className="booking-form" onSubmit={handleSubmit}>
        <div className="field">
          <label htmlFor="biz-name">Business name</label>
          <input
            id="biz-name"
            className="input"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="biz-slug">Booking address (optional)</label>
          <input
            id="biz-slug"
            className="input"
            placeholder="e.g. glow-salon"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
          />
          <span className="fine-print">
            Letters, numbers and dashes. Leave it empty to use your business name.
          </span>
        </div>

        {error && (
          <p className="error" style={{ margin: 0 }}>
            {error}
          </p>
        )}

        <button className="btn" type="submit" disabled={busy}>
          {busy ? 'Creating...' : 'Create my business'}
        </button>
      </form>
    </div>
  )
}