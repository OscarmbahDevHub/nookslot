const { test, after, beforeEach } = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const { app, pool, resetDb } = require('./helpers')
const { auth, registerAndLogin } = require('./factory')

beforeEach(resetDb)
after(() => pool.end())

const valid = {
  email: 'owner@test.com',
  password: 'Password123',
  full_name: 'Test Owner',
  role: 'owner',
}

test('sign-up creates an account and never returns or stores the plain password', async () => {
  const res = await request(app).post('/api/auth/register').send(valid)

  assert.equal(res.status, 201)
  assert.equal(res.body.email, 'owner@test.com')
  assert.equal(res.body.role, 'owner')
  assert.equal(res.body.password, undefined)
  assert.equal(res.body.password_hash, undefined)

  const stored = await pool.query('SELECT password_hash FROM users WHERE email = $1', [
    valid.email,
  ])
  assert.notEqual(stored.rows[0].password_hash, valid.password)
})

test('the same email cannot sign up twice', async () => {
  await request(app).post('/api/auth/register').send(valid)
  const second = await request(app).post('/api/auth/register').send(valid)

  assert.equal(second.status, 409)
})

test('a password shorter than 8 characters is rejected', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ ...valid, password: 'short' })

  assert.equal(res.status, 400)
})

test('sign-up without required fields is rejected', async () => {
  const res = await request(app).post('/api/auth/register').send({ email: 'a@test.com' })

  assert.equal(res.status, 400)
})

test('an unknown role becomes a customer, so nobody can sign up as an admin', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ ...valid, role: 'admin' })

  assert.equal(res.status, 201)
  assert.equal(res.body.role, 'customer')
})

test('emails are not case sensitive', async () => {
  await request(app)
    .post('/api/auth/register')
    .send({ ...valid, email: 'Owner@Test.com' })
  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: 'OWNER@test.COM', password: valid.password })

  assert.equal(login.status, 200)
})

test('login with the right password returns a token and no password hash', async () => {
  await request(app).post('/api/auth/register').send(valid)
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: valid.email, password: valid.password })

  assert.equal(res.status, 200)
  assert.equal(typeof res.body.token, 'string')
  assert.equal(res.body.user.email, valid.email)
  assert.equal(res.body.user.password_hash, undefined)
})

test('a wrong password and an unknown email give the same error', async () => {
  await request(app).post('/api/auth/register').send(valid)
  const wrongPassword = await request(app)
    .post('/api/auth/login')
    .send({ email: valid.email, password: 'WrongPassword1' })
  const unknownEmail = await request(app)
    .post('/api/auth/login')
    .send({ email: 'nobody@test.com', password: 'Password123' })

  assert.equal(wrongPassword.status, 401)
  assert.equal(unknownEmail.status, 401)
  assert.equal(wrongPassword.body.error, unknownEmail.body.error)
})

test('a protected route needs a login token', async () => {
  const res = await request(app).get('/api/auth/me')

  assert.equal(res.status, 401)
})

test('a made-up token is rejected', async () => {
  const res = await request(app).get('/api/auth/me').set(auth('not-a-real-token'))

  assert.equal(res.status, 401)
})

test('a valid token returns the logged-in user', async () => {
  const owner = await registerAndLogin({ role: 'owner' })
  const res = await request(app).get('/api/auth/me').set(auth(owner.token))

  assert.equal(res.status, 200)
  assert.equal(res.body.email, owner.email)
})