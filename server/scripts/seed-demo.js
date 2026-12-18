require('dotenv').config()
const crypto = require('crypto')
const bcrypt = require('bcrypt')
const pool = require('../src/db')
const { DEMO_EMAIL } = require('../src/lib/demo')

const DEMO_SLUG = 'demo-salon'

// A moment at the given hour in Lagos time (UTC+1), some days from now.
// The demo salon is closed on Sundays, so those move to Monday.
function slotAt(daysFromNow, hourLagos) {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + daysFromNow)
  if (d.getUTCDay() === 0) d.setUTCDate(d.getUTCDate() + 1)
  d.setUTCHours(hourLagos - 1, 0, 0, 0)
  return d
}

function daysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000)
}

async function seedDemo(db = pool) {
  const client = await db.connect()

  try {
    await client.query('BEGIN')

    // Remove the old demo account and everything that belongs to it
    const existing = await client.query('SELECT id FROM users WHERE email = $1', [DEMO_EMAIL])
    if (existing.rows[0]) {
      const userId = existing.rows[0].id
      await client.query(
        'DELETE FROM bookings WHERE business_id IN (SELECT id FROM businesses WHERE owner_id = $1)',
        [userId]
      )
      await client.query('DELETE FROM businesses WHERE owner_id = $1', [userId])
      await client.query('DELETE FROM users WHERE id = $1', [userId])
    }

    const taken = await client.query('SELECT 1 FROM businesses WHERE slug = $1', [DEMO_SLUG])
    if (taken.rows[0]) {
      throw new Error(`The booking address "${DEMO_SLUG}" is already used by another business`)
    }

    // The password is random and never shown, so nobody can log in with it.
    // The "Try the demo" button is the only way in.
    const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)
    const user = await client.query(
      `INSERT INTO users (email, password_hash, full_name, role)
       VALUES ($1, $2, 'Demo Owner', 'owner') RETURNING id`,
      [DEMO_EMAIL, passwordHash]
    )

    const business = await client.query(
      `INSERT INTO businesses (owner_id, slug, name)
       VALUES ($1, $2, 'Demo Salon') RETURNING id`,
      [user.rows[0].id, DEMO_SLUG]
    )
    const businessId = business.rows[0].id

    const catalogue = [
      { key: 'braids', name: 'Knotless braids', description: 'Medium size, mid-back length', minutes: 120, priceNaira: 25000, deposit: 50 },
      { key: 'silk', name: 'Silk press', description: 'Wash, blow-dry and silk finish', minutes: 90, priceNaira: 18000, deposit: 30 },
      { key: 'wash', name: 'Hair wash and style', description: null, minutes: 60, priceNaira: 8000, deposit: 100 },
    ]

    const services = {}
    for (const item of catalogue) {
      const result = await client.query(
        `INSERT INTO services
           (business_id, name, description, duration_minutes, price_kobo, deposit_percent)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [businessId, item.name, item.description, item.minutes, item.priceNaira * 100, item.deposit]
      )
      services[item.key] = { id: result.rows[0].id, ...item, priceKobo: item.priceNaira * 100 }
    }

    // Monday to Friday 09:00 to 18:00, Saturday 10:00 to 16:00
    const hours = [1, 2, 3, 4, 5].map((day) => [day, '09:00', '18:00']).concat([[6, '10:00', '16:00']])
    for (const [day, opens, closes] of hours) {
      await client.query(
        `INSERT INTO working_hours (business_id, day_of_week, opens_at, closes_at)
         VALUES ($1, $2, $3, $4)`,
        [businessId, day, opens, closes]
      )
    }

    async function addBooking({ service, start, status, name, paymentStatus, paidAt }) {
      const total = service.priceKobo
      const deposit = Math.round((total * service.deposit) / 100)
      const end = new Date(start.getTime() + service.minutes * 60000)
      const slug = name.toLowerCase().replace(/[^a-z]+/g, '.')

      const booking = await client.query(
        `INSERT INTO bookings
           (business_id, service_id, guest_name, guest_email, guest_phone,
            starts_at, ends_at, status, total_kobo, deposit_kobo)
         VALUES ($1, $2, $3, $4, '08012345678', $5, $6, $7, $8, $9) RETURNING id`,
        [businessId, service.id, name, `${slug}@example.com`, start, end, status, total, deposit]
      )

      await client.query(
        `INSERT INTO payments (booking_id, reference, amount_kobo, status, paid_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [booking.rows[0].id, `DEMO-${crypto.randomBytes(6).toString('hex')}`, deposit, paymentStatus, paidAt]
      )
    }

    await addBooking({ service: services.braids, start: slotAt(2, 10), status: 'confirmed', name: 'Amaka Obi', paymentStatus: 'success', paidAt: new Date() })
    await addBooking({ service: services.silk, start: slotAt(3, 12), status: 'confirmed', name: 'Ngozi Eze', paymentStatus: 'success', paidAt: daysAgo(2) })
    await addBooking({ service: services.wash, start: slotAt(4, 14), status: 'confirmed', name: 'Tunde Adebayo', paymentStatus: 'success', paidAt: daysAgo(1) })
    await addBooking({ service: services.braids, start: slotAt(5, 10), status: 'cancelled', name: 'Chidi Okafor', paymentStatus: 'refunded', paidAt: daysAgo(3) })
    await addBooking({ service: services.wash, start: slotAt(-4, 14), status: 'completed', name: 'Fatima Bello', paymentStatus: 'success', paidAt: daysAgo(5) })

    await client.query('COMMIT')
    return { slug: DEMO_SLUG, services: 3, bookings: 5 }
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {})
    throw err
  } finally {
    client.release()
  }
}

if (require.main === module) {
  try {
    console.log(`Seeding the database on host: ${new URL(process.env.DATABASE_URL).hostname}`)
  } catch {
    // Not a URL we can read; let the connection report the problem
  }

  seedDemo()
    .then((result) => {
      console.log(`Demo account ready: ${result.services} services, ${result.bookings} bookings.`)
      console.log(`Booking page: /b/${result.slug}`)
    })
    .catch((err) => {
      console.error('Seeding failed:', err.message)
      process.exitCode = 1
    })
    .finally(() => pool.end())
}

module.exports = { seedDemo, DEMO_SLUG }