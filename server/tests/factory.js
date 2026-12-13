const request = require('supertest')
const { app } = require('./helpers')

let counter = 0

function uniqueEmail(prefix) {
  counter += 1
  return `${prefix}${counter}@test.com`
}

function auth(token) {
  return { Authorization: `Bearer ${token}` }
}

async function registerAndLogin({ role = 'owner', email, password = 'Password123' } = {}) {
  const address = email || uniqueEmail(role)
  await request(app)
    .post('/api/auth/register')
    .send({ email: address, password, full_name: 'Test User', role })
  const login = await request(app).post('/api/auth/login').send({ email: address, password })
  return { token: login.body.token, user: login.body.user, email: address, password }
}

async function createBusiness(token, name = 'Glow Salon') {
  const res = await request(app).post('/api/businesses').set(auth(token)).send({ name })
  return res.body
}

async function createService(token, businessId, overrides = {}) {
  const res = await request(app)
    .post(`/api/businesses/${businessId}/services`)
    .set(auth(token))
    .send({
      name: 'Knotless braids',
      duration_minutes: 120,
      price_naira: 25000,
      deposit_percent: 50,
      ...overrides,
    })
  return res.body
}

// Monday to Friday, 09:00 to 18:00
async function openWeekdays(token, businessId) {
  const hours = [1, 2, 3, 4, 5].map((day) => ({
    day_of_week: day,
    opens_at: '09:00',
    closes_at: '18:00',
  }))
  await request(app)
    .put(`/api/businesses/${businessId}/working-hours`)
    .set(auth(token))
    .send({ hours })
}

// An owner with a business, a 2-hour service (25,000 naira, 50% deposit) and opening hours
async function setupBusiness() {
  const owner = await registerAndLogin({ role: 'owner' })
  const business = await createBusiness(owner.token)
  const service = await createService(owner.token, business.id)
  await openWeekdays(owner.token, business.id)
  return { owner, business, service }
}

// A start time on a weekday at least a week ahead, at the given hour in Lagos time (UTC+1)
function futureSlot(hourLagos = 9, daysAhead = 7) {
  const d = new Date()
  d.setUTCDate(d.getUTCDate() + daysAhead)
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) {
    d.setUTCDate(d.getUTCDate() + 1)
  }
  d.setUTCHours(hourLagos - 1, 0, 0, 0)
  return d.toISOString()
}

function pastSlot() {
  const d = new Date(Date.now() - 24 * 60 * 60 * 1000)
  d.setUTCMinutes(0, 0, 0)
  return d.toISOString()
}

function bookSlot(slug, serviceId, start, guest = {}) {
  return request(app)
    .post(`/api/businesses/${slug}/bookings`)
    .send({
      service_id: serviceId,
      start,
      guest_name: 'Amaka Obi',
      guest_email: 'amaka@test.com',
      ...guest,
    })
}

module.exports = {
  auth,
  registerAndLogin,
  createBusiness,
  createService,
  openWeekdays,
  setupBusiness,
  futureSlot,
  pastSlot,
  bookSlot,
}