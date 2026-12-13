const { test, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const { app, pool, resetDb } = require('./helpers')
const { setupBusiness, futureSlot, pastSlot, bookSlot } = require('./factory')

beforeEach(resetDb)
after(() => pool.end())

test('a free slot can be booked and starts pending with a hold', async () => {
  const { business, service } = await setupBusiness()
  const res = await bookSlot(business.slug, service.id, futureSlot(9))

  assert.equal(res.status, 201)
  assert.equal(res.body.status, 'pending')
  assert.equal(res.body.total_naira, 25000)
  assert.equal(res.body.deposit_naira, 12500)
  assert.ok(res.body.hold_expires_at)
})

test('the same slot cannot be booked twice', async () => {
  const { business, service } = await setupBusiness()
  const start = futureSlot(9)

  const first = await bookSlot(business.slug, service.id, start)
  const second = await bookSlot(business.slug, service.id, start, {
    guest_name: 'Someone Else',
    guest_email: 'else@test.com',
  })

  assert.equal(first.status, 201)
  assert.equal(second.status, 409)
  assert.match(second.body.error, /no longer available/)
})

test('an overlapping slot is rejected', async () => {
  const { business, service } = await setupBusiness()

  const first = await bookSlot(business.slug, service.id, futureSlot(9))
  // The service lasts 2 hours, so 10:00 overlaps the 09:00 to 11:00 booking
  const second = await bookSlot(business.slug, service.id, futureSlot(10))

  assert.equal(first.status, 201)
  assert.equal(second.status, 409)
})

test('back-to-back bookings are allowed', async () => {
  const { business, service } = await setupBusiness()

  const first = await bookSlot(business.slug, service.id, futureSlot(9))
  const second = await bookSlot(business.slug, service.id, futureSlot(11))

  assert.equal(first.status, 201)
  assert.equal(second.status, 201)
})

test('a time outside opening hours is rejected', async () => {
  const { business, service } = await setupBusiness()
  const res = await bookSlot(business.slug, service.id, futureSlot(20))

  assert.equal(res.status, 400)
  assert.match(res.body.error, /opening hours/)
})

test('a time in the past is rejected', async () => {
  const { business, service } = await setupBusiness()
  const res = await bookSlot(business.slug, service.id, pastSlot())

  assert.equal(res.status, 400)
})

test('guests must give a name and an email', async () => {
  const { business, service } = await setupBusiness()
  const res = await bookSlot(business.slug, service.id, futureSlot(9), {
    guest_name: '',
    guest_email: '',
  })

  assert.equal(res.status, 400)
})

test('a booked slot disappears from the availability list', async () => {
  const { business, service } = await setupBusiness()
  const start = futureSlot(9)
  const date = start.slice(0, 10)

  await bookSlot(business.slug, service.id, start)

  const res = await request(app).get(
    `/api/businesses/${business.slug}/availability?date=${date}&service_id=${service.id}`
  )
  const labels = res.body.slots.map((slot) => slot.label)

  assert.equal(res.status, 200)
  assert.ok(!labels.includes('09:00'))
  assert.ok(!labels.includes('10:00'))
  assert.ok(labels.includes('11:00'))
})

test('an unpaid booking frees its slot when the hold expires', async () => {
  const { business, service } = await setupBusiness()
  const start = futureSlot(9)

  const first = await bookSlot(business.slug, service.id, start)
  await pool.query(
    "UPDATE bookings SET hold_expires_at = now() - interval '1 minute' WHERE id = $1",
    [first.body.id]
  )

  const second = await bookSlot(business.slug, service.id, start, {
    guest_name: 'Someone Else',
    guest_email: 'else@test.com',
  })
  const old = await pool.query('SELECT status FROM bookings WHERE id = $1', [first.body.id])

  assert.equal(second.status, 201)
  assert.equal(old.rows[0].status, 'expired')
})