const { test, after, beforeEach, afterEach, mock } = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const { app, pool, resetDb } = require('./helpers')
const { auth, setupBusiness, futureSlot, bookSlot } = require('./factory')
const { seedDemo } = require('../scripts/seed-demo')

beforeEach(async () => {
  await resetDb()
  await seedDemo()
  // Fail loudly if the server ever tries to reach Paystack in a test that should not
  mock.method(globalThis, 'fetch', () => {
    throw new Error('This test must not call Paystack')
  })
})
afterEach(() => mock.restoreAll())
after(() => pool.end())

// A real paid booking with a normal Paystack-style reference
async function paidRealBooking() {
  const { owner, business, service } = await setupBusiness()
  const booking = await bookSlot(business.slug, service.id, futureSlot(9))
  await pool.query(
    `INSERT INTO payments (booking_id, reference, amount_kobo, status, paid_at)
     VALUES ($1, 'NS-real-1', 1250000, 'success', now())`,
    [booking.body.id]
  )
  await pool.query("UPDATE bookings SET status = 'confirmed' WHERE id = $1", [booking.body.id])
  return { owner, bookingId: booking.body.id }
}

test('cancelling a paid demo booking refunds it without calling Paystack', async () => {
  const demo = await request(app).post('/api/auth/demo')
  const mine = await request(app).get('/api/businesses/mine').set(auth(demo.body.token))
  const list = await request(app)
    .get(`/api/businesses/${mine.body[0].id}/bookings?status=confirmed`)
    .set(auth(demo.body.token))

  assert.equal(list.body.length, 3)
  const target = list.body[0]

  const res = await request(app)
    .post(`/api/bookings/${target.id}/cancel`)
    .set(auth(demo.body.token))

  assert.equal(res.status, 200)
  assert.equal(res.body.status, 'cancelled')
  assert.equal(res.body.refund, 'full')

  const payment = await pool.query('SELECT status FROM payments WHERE booking_id = $1', [
    target.id,
  ])
  assert.equal(payment.rows[0].status, 'refunded')
  assert.equal(globalThis.fetch.mock.callCount(), 0)
})

test('cancelling a real paid booking still asks Paystack for the refund', async () => {
  mock.restoreAll()
  mock.method(globalThis, 'fetch', async () => ({
    ok: true,
    status: 200,
    json: async () => ({ status: true, data: {} }),
  }))

  const { owner, bookingId } = await paidRealBooking()
  const res = await request(app)
    .post(`/api/bookings/${bookingId}/cancel`)
    .set(auth(owner.token))

  assert.equal(res.status, 200)
  assert.equal(res.body.refund, 'full')
  assert.equal(globalThis.fetch.mock.callCount(), 1)

  const [url, options] = globalThis.fetch.mock.calls[0].arguments
  assert.match(url, /\/refund$/)
  assert.match(options.body, /NS-real-1/)

  const payment = await pool.query('SELECT status FROM payments WHERE booking_id = $1', [
    bookingId,
  ])
  assert.equal(payment.rows[0].status, 'refunded')
})

test('if Paystack refuses a real refund, the booking is not cancelled', async () => {
  mock.restoreAll()
  mock.method(globalThis, 'fetch', async () => ({
    ok: false,
    status: 400,
    json: async () => ({ status: false, message: 'Refund failed' }),
  }))
  mock.method(console, 'error', () => {})

  const { owner, bookingId } = await paidRealBooking()
  const res = await request(app)
    .post(`/api/bookings/${bookingId}/cancel`)
    .set(auth(owner.token))

  assert.equal(res.status, 502)

  const booking = await pool.query('SELECT status FROM bookings WHERE id = $1', [bookingId])
  const payment = await pool.query('SELECT status FROM payments WHERE booking_id = $1', [
    bookingId,
  ])
  assert.equal(booking.rows[0].status, 'confirmed')
  assert.equal(payment.rows[0].status, 'success')
})