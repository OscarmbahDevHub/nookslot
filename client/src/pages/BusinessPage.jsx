import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

const naira = new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  maximumFractionDigits: 0,
})

export default function BusinessPage() {
  const { slug } = useParams()
  const [state, setState] = useState({
    loading: true,
    business: null,
    services: [],
    error: '',
  })

  useEffect(() => {
    let cancelled = false

    async function load() {
      try {
        const [bizRes, svcRes] = await Promise.all([
          fetch(`/api/businesses/${slug}`),
          fetch(`/api/businesses/${slug}/services`),
        ])
        if (bizRes.status === 404) {
          throw new Error('We could not find that business.')
        }
        if (!bizRes.ok || !svcRes.ok) {
          throw new Error('Something went wrong. Please try again.')
        }
        const business = await bizRes.json()
        const services = await svcRes.json()
        if (!cancelled) {
          setState({ loading: false, business, services, error: '' })
        }
      } catch (err) {
        if (!cancelled) {
          setState({ loading: false, business: null, services: [], error: err.message })
        }
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [slug])

  const { loading, business, services, error } = state

  if (loading) return <p className="page muted">Loading...</p>
  if (error) return <p className="page error">{error}</p>

  return (
    <section className="page">
      <h1>{business.name}</h1>
      <p className="muted">Choose a service to book</p>

      {services.length === 0 && <p className="muted">No services yet.</p>}

      {services.map((service) => (
        <div className="card" key={service.id}>
          <div>
            <h2>{service.name}</h2>
            {service.description && <p className="muted">{service.description}</p>}
            <p className="muted">{service.duration_minutes} min</p>
          </div>
          <div className="price">
            {naira.format(service.price_naira)}
            {service.deposit_percent < 100 && (
              <div className="muted" style={{ fontWeight: 400, fontSize: '0.85rem' }}>
                {service.deposit_percent}% deposit
              </div>
            )}
            <Link
              className="btn"
              style={{ display: 'inline-block', marginTop: 10, fontSize: '0.95rem' }}
              to={`/b/${slug}/book/${service.id}`}
            >
              Book
            </Link>
          </div>
        </div>
      ))}
    </section>
  )
}