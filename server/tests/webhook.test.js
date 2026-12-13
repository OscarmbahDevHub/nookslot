const { test, after, beforeEach, afterEach, mock } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const request = require('supertest')
const { app, pool, resetDb } = require('./helpers')
const { setupBusiness, futureSlot, bookSlot } = require('./factory')

beforeEach(async () => {
  await resetDb()
  // The webhook route logs warnings for odd events on purpose; keep the test output clean
  mock.method(console, 'warn', () => {})
})
afterEach(() => mock.restoreAll())
after(() => pool.end())

function sign(body) {
  return crypto
    .createHmac('sha512', process.env.PAYSTACK_SECRET_KEY)
    .update(body)
    .digest('hex')
}

function chargeSuccess(reference, amount = 1250000) {
  return JSON.stringify({
    event: 'charge.success',
    data: { id: 123456, reference, amount, currency: 'NGN' },
  })
}

function sendWebhook(body, signature) {
  const req = request(app).post('/api/webhooks/paystack').set('Content-Type', 'application/json')
  if (signature) req.set('x-paystack-signature', signature)
  return req.send(body)
}

// A pending booking with a started payment of 12,500 naira (the 50% deposit)
async function pendingPayment() {
  const { business, service } = await setupBusiness()
  const booking = await bookSlot(business.slug, service.id, futureSlot(9))
  assert.equal(booking.status, 201)

  const reference = `NS-test-${crypto.randomBytes(4).toString('hex')}`
  await pool.query(
    'INSERT INTO payments (booking_id, reference, amount_kobo) VALUES ($1, $2, $3)',
    [booking.body.id, reference, 1250000]
  )
  return { bookingId: booking.body.id, reference }
}

async function statuses(bookingId, reference) {
  const booking = await pool.query('SELECT status FROM bookings WHERE id = $1', [bookingId])
  const payment = await pool.query('SELECT status FROM payments WHERE reference = $1', [reference])
  return { booking: booking.rows[0].status, payment: payment.rows[0].status }
}

test('a webhook with no signature is rejected', async () => {
  const { bookingId, reference } = await pendingPayment()
  const res = await sendWebhook(chargeSuccess(reference))

  assert.equal(res.status, 401)
  assert.deepEqual(await statuses(bookingId, reference), {
    booking: 'pending',
    payment: 'initiated',
  })
})

test('a webhook with a wrong signature is rejected', async () => {
  const { bookingId, reference } = await pendingPayment()
  const res = await sendWebhook(chargeSuccess(reference), 'not-a-real-signature')

  assert.equal(res.status, 401)
  assert.deepEqual(await statuses(bookingId, reference), {
    booking: 'pending',
    payment: 'initiated',
  })
})

test('a body changed after signing is rejected', async () => {
  const { bookingId, reference } = await pendingPayment()
  const signature = sign(chargeSuccess(reference, 100))
  const res = await sendWebhook(chargeSuccess(reference, 1250000), signature)

  assert.equal(res.status, 401)
  assert.equal((await statuses(bookingId, reference)).booking, 'pending')
})

test('a correctly signed charge.success confirms the booking', async () => {
  const { bookingId, reference } = await pendingPayment()
  const body = chargeSuccess(reference)
  const res = await sendWebhook(body, sign(body))

  assert.equal(res.status, 200)
  assert.deepEqual(await statuses(bookingId, reference), {
    booking: 'confirmed',
    payment: 'success',
  })
})

test('a repeated webhook is ignored and nothing is processed twice', async () => {
  const { bookingId, reference } = await pendingPayment()
  const body = chargeSuccess(reference)
  const signature = sign(body)

  const first = await sendWebhook(body, signature)
  const second = await sendWebhook(body, signature)

  assert.equal(first.status, 200)
  assert.equal(second.status, 200)
  assert.equal(second.body.duplicate, true)

  const events = await pool.query('SELECT count(*)::int AS n FROM webhook_events')
  assert.equal(events.rows[0].n, 1)
  assert.equal((await statuses(bookingId, reference)).booking, 'confirmed')
})

test('a payment for the wrong amount does not confirm the booking', async () => {
  const { bookingId, reference } = await pendingPayment()
  const body = chargeSuccess(reference, 100)
  const res = await sendWebhook(body, sign(body))

  assert.equal(res.status, 200)
  assert.deepEqual(await statuses(bookingId, reference), {
    booking: 'pending',
    payment: 'initiated',
  })
})

test('a webhook for an unknown payment is accepted and changes nothing', async () => {
  const body = chargeSuccess('NS-does-not-exist')
  const res = await sendWebhook(body, sign(body))

  assert.equal(res.status, 200)
  const payments = await pool.query('SELECT count(*)::int AS n FROM payments')
  assert.equal(payments.rows[0].n, 0)
})