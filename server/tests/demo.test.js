const { test, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const { app, pool, resetDb } = require('./helpers')
const {
  auth,
  registerAndLogin,
  createBusiness,
  setupBusiness,
  futureSlot,
  bookSlot,
} = require('./factory')
const { seedDemo, DEMO_SLUG } = require('../scripts/seed-demo')
const { DEMO_EMAIL } = require('../src/lib/demo')

beforeEach(resetDb)
after(() => pool.end())

test('the demo login says so when the demo account has not been set up', async () => {
  const res = await request(app).post('/api/auth/demo')

  assert.equal(res.status, 404)
})

test('after seeding, the demo login returns a token for the demo owner', async () => {
  await seedDemo()
  const res = await request(app).post('/api/auth/demo')

  assert.equal(res.status, 200)
  assert.equal(typeof res.body.token, 'string')
  assert.equal(res.body.user.email, DEMO_EMAIL)
  assert.equal(res.body.user.role, 'owner')
  assert.equal(res.body.user.password_hash, undefined)
})

test('the demo owner sees the sample business with its bookings and revenue', async () => {
  await seedDemo()
  const demo = await request(app).post('/api/auth/demo')
  const mine = await request(app).get('/api/businesses/mine').set(auth(demo.body.token))

  assert.equal(mine.body.length, 1)
  assert.equal(mine.body[0].slug, DEMO_SLUG)

  const businessId = mine.body[0].id
  const summary = await request(app)
    .get(`/api/businesses/${businessId}/summary`)
    .set(auth(demo.body.token))
  assert.equal(summary.body.total_revenue_naira, 33900)
  assert.equal(summary.body.upcoming_bookings, 3)

  const bookings = await request(app)
    .get(`/api/businesses/${businessId}/bookings`)
    .set(auth(demo.body.token))
  const statuses = bookings.body.map((booking) => booking.status).sort()
  assert.deepEqual(statuses, ['cancelled', 'completed', 'confirmed', 'confirmed', 'confirmed'])
})

test('running the seed twice does not create duplicates', async () => {
  await seedDemo()
  await seedDemo()

  const counts = await pool.query(
    `SELECT
       (SELECT count(*)::int FROM users WHERE email = $1) AS users,
       (SELECT count(*)::int FROM businesses WHERE slug = $2) AS businesses,
       (SELECT count(*)::int FROM services) AS services,
       (SELECT count(*)::int FROM bookings) AS bookings,
       (SELECT count(*)::int FROM payments) AS payments`,
    [DEMO_EMAIL, DEMO_SLUG]
  )

  assert.deepEqual(counts.rows[0], {
    users: 1,
    businesses: 1,
    services: 3,
    bookings: 5,
    payments: 5,
  })
})

test('seeding leaves other owners and their data alone', async () => {
  const other = await setupBusiness()
  await bookSlot(other.business.slug, other.service.id, futureSlot(9))

  await seedDemo()
  await seedDemo()

  const business = await pool.query('SELECT count(*)::int AS n FROM businesses WHERE id = $1', [
    other.business.id,
  ])
  const bookings = await pool.query(
    'SELECT count(*)::int AS n FROM bookings WHERE business_id = $1',
    [other.business.id]
  )
  assert.equal(business.rows[0].n, 1)
  assert.equal(bookings.rows[0].n, 1)
})

test("the demo owner cannot see another owner's business data", async () => {
  const other = await setupBusiness()
  await seedDemo()
  const demo = await request(app).post('/api/auth/demo')

  const res = await request(app)
    .get(`/api/businesses/${other.business.id}/bookings`)
    .set(auth(demo.body.token))

  assert.equal(res.status, 404)
})

test('seeding refuses to run if another business already uses the demo address', async () => {
  const owner = await registerAndLogin({ role: 'owner' })
  const squatter = await createBusiness(owner.token, 'Demo Salon')
  assert.equal(squatter.slug, DEMO_SLUG)

  await assert.rejects(seedDemo(), /already used/)

  const still = await pool.query('SELECT count(*)::int AS n FROM businesses WHERE id = $1', [
    squatter.id,
  ])
  assert.equal(still.rows[0].n, 1)
})