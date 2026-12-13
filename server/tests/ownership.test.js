const { test, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const { app, pool, resetDb } = require('./helpers')
const { auth, registerAndLogin, setupBusiness, futureSlot, bookSlot } = require('./factory')

beforeEach(resetDb)
after(() => pool.end())

// Two separate owners, each with their own business
async function twoOwners() {
  const a = await setupBusiness()
  const b = await setupBusiness()
  return { a, b }
}

test('a customer account cannot create a business', async () => {
  const customer = await registerAndLogin({ role: 'customer' })
  const res = await request(app)
    .post('/api/businesses')
    .set(auth(customer.token))
    .send({ name: 'Sneaky Salon' })

  assert.equal(res.status, 403)
})

test('someone who is not logged in cannot create a business', async () => {
  const res = await request(app).post('/api/businesses').send({ name: 'Sneaky Salon' })

  assert.equal(res.status, 401)
})

test("an owner cannot add a service to another owner's business", async () => {
  const { a, b } = await twoOwners()
  const res = await request(app)
    .post(`/api/businesses/${b.business.id}/services`)
    .set(auth(a.owner.token))
    .send({ name: 'Intruder service', duration_minutes: 60, price_naira: 1000 })

  assert.equal(res.status, 404)
})

test("an owner cannot change another owner's opening hours", async () => {
  const { a, b } = await twoOwners()
  const res = await request(app)
    .put(`/api/businesses/${b.business.id}/working-hours`)
    .set(auth(a.owner.token))
    .send({ hours: [{ day_of_week: 1, opens_at: '00:00', closes_at: '23:00' }] })

  assert.equal(res.status, 404)
})

test("an owner cannot see another owner's bookings", async () => {
  const { a, b } = await twoOwners()
  await bookSlot(b.business.slug, b.service.id, futureSlot(9))
  const res = await request(app)
    .get(`/api/businesses/${b.business.id}/bookings`)
    .set(auth(a.owner.token))

  assert.equal(res.status, 404)
})

test("an owner cannot see another owner's revenue summary", async () => {
  const { a, b } = await twoOwners()
  const res = await request(app)
    .get(`/api/businesses/${b.business.id}/summary`)
    .set(auth(a.owner.token))

  assert.equal(res.status, 404)
})

test("an owner cannot edit another owner's service", async () => {
  const { a, b } = await twoOwners()
  const res = await request(app)
    .put(`/api/services/${b.service.id}`)
    .set(auth(a.owner.token))
    .send({ name: 'Hacked', price_naira: 1 })

  assert.equal(res.status, 404)

  const stored = await pool.query('SELECT name FROM services WHERE id = $1', [b.service.id])
  assert.equal(stored.rows[0].name, 'Knotless braids')
})

test("an owner cannot set the payout account of another owner's business", async () => {
  const { a, b } = await twoOwners()
  const res = await request(app)
    .put(`/api/businesses/${b.business.id}/payout`)
    .set(auth(a.owner.token))
    .send({ bank_code: '057', account_number: '1000000001' })

  assert.equal(res.status, 404)
})

test('a customer account cannot open the owner dashboard data', async () => {
  const { a } = await twoOwners()
  const customer = await registerAndLogin({ role: 'customer' })
  const res = await request(app)
    .get(`/api/businesses/${a.business.id}/bookings`)
    .set(auth(customer.token))

  assert.equal(res.status, 403)
})

test("an owner cannot cancel another owner's booking", async () => {
  const { a, b } = await twoOwners()
  const booking = await bookSlot(b.business.slug, b.service.id, futureSlot(9))
  const res = await request(app)
    .post(`/api/bookings/${booking.body.id}/cancel`)
    .set(auth(a.owner.token))

  assert.equal(res.status, 404)

  const stored = await pool.query('SELECT status FROM bookings WHERE id = $1', [booking.body.id])
  assert.equal(stored.rows[0].status, 'pending')
})

test('an owner can cancel their own unpaid booking and the slot becomes free again', async () => {
  const { a } = await twoOwners()
  const start = futureSlot(9)
  const booking = await bookSlot(a.business.slug, a.service.id, start)

  const cancel = await request(app)
    .post(`/api/bookings/${booking.body.id}/cancel`)
    .set(auth(a.owner.token))
  assert.equal(cancel.status, 200)
  assert.equal(cancel.body.status, 'cancelled')
  assert.equal(cancel.body.refund, 'not_needed')

  const again = await bookSlot(a.business.slug, a.service.id, start, {
    guest_name: 'Someone Else',
    guest_email: 'else@test.com',
  })
  assert.equal(again.status, 201)
})

test('a booking cannot be cancelled twice', async () => {
  const { a } = await twoOwners()
  const booking = await bookSlot(a.business.slug, a.service.id, futureSlot(9))

  const first = await request(app)
    .post(`/api/bookings/${booking.body.id}/cancel`)
    .set(auth(a.owner.token))
  const second = await request(app)
    .post(`/api/bookings/${booking.body.id}/cancel`)
    .set(auth(a.owner.token))

  assert.equal(first.status, 200)
  assert.equal(second.status, 409)
})

test('the public business page does not expose payout details', async () => {
  const { a } = await twoOwners()
  const res = await request(app).get(`/api/businesses/${a.business.slug}`)

  assert.equal(res.status, 200)
  const keys = Object.keys(res.body)
  assert.ok(!keys.some((key) => key.startsWith('payout') || key.startsWith('paystack')))
  assert.ok(!keys.includes('commission_percent'))
})