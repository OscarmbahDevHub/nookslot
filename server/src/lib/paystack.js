const PAYSTACK_URL = 'https://api.paystack.co'

async function paystack(path, options = {}) {
  const response = await fetch(`${PAYSTACK_URL}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
      'Content-Type': 'application/json',
    },
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok || body.status === false) {
    const error = new Error(body.message || `Paystack error ${response.status}`)
    error.status = response.status
    throw error
  }
  return body.data
}

module.exports = { paystack }