require('dotenv').config()

const testUrl = process.env.TEST_DATABASE_URL

if (!testUrl) {
  throw new Error(
    'TEST_DATABASE_URL is not set. Add it to server/.env (it must point to a database whose name ends in _test).'
  )
}

const dbName = new URL(testUrl).pathname.replace('/', '')
if (!dbName.endsWith('_test')) {
  throw new Error(
    `Refusing to run tests: "${dbName}" does not end in _test. Tests wipe their database.`
  )
}

// These must be set before the app is loaded, so the app uses the test database
process.env.DATABASE_URL = testUrl
process.env.JWT_SECRET = 'test-jwt-secret'
process.env.PAYSTACK_SECRET_KEY = 'sk_test_unit_tests'

const pool = require('../src/db')
const app = require('../src/app')

async function resetDb() {
  await pool.query(
    'TRUNCATE webhook_events, payments, bookings, working_hours, services, businesses, users RESTART IDENTITY CASCADE'
  )
}

module.exports = { app, pool, resetDb }