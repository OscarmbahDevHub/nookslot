const { test, after } = require('node:test')
const assert = require('node:assert/strict')
const request = require('supertest')
const { app, pool, resetDb } = require('./helpers')

after(() => pool.end())

test('health check reports the test database is connected', async () => {
  const res = await request(app).get('/api/health')
  assert.equal(res.status, 200)
  assert.equal(res.body.database, 'connected')
})

test('the test database starts empty after a reset', async () => {
  await resetDb()
  const result = await pool.query('SELECT count(*)::int AS n FROM users')
  assert.equal(result.rows[0].n, 0)
})