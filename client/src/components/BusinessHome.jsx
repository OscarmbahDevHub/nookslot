import { useState } from 'react'
import { Link } from 'react-router-dom'
import BusinessPanel from './BusinessPanel'
import HoursPanel from './HoursPanel'
import PayoutPanel from './PayoutPanel'
import ServicesPanel from './ServicesPanel'
import '../manage.css'

const TABS = [
  { id: 'bookings', label: 'Bookings' },
  { id: 'services', label: 'Services' },
  { id: 'hours', label: 'Opening hours' },
  { id: 'payouts', label: 'Payouts' },
]

export default function BusinessHome({ business, token }) {
  const [tab, setTab] = useState('bookings')

  return (
    <>
      <div className="tabs">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`tab${tab === item.id ? ' active' : ''}`}
            onClick={() => setTab(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'bookings' && <BusinessPanel business={business} token={token} />}

      {tab !== 'bookings' && (
        <>
          <h1>{business.name}</h1>
          <p className="muted">
            <Link to={`/b/${business.slug}`}>View your booking page</Link>
          </p>
          {tab === 'services' && <ServicesPanel business={business} token={token} />}
          {tab === 'hours' && <HoursPanel business={business} token={token} />}
          {tab === 'payouts' && <PayoutPanel business={business} token={token} />}
        </>
      )}
    </>
  )
}