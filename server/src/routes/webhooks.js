const express = require('express');
const crypto = require('crypto');
const pool = require('../db');

const router = express.Router();

function signatureIsValid(req) {
  const signature = req.headers['x-paystack-signature'];
  if (!signature || !req.rawBody || !process.env.PAYSTACK_SECRET_KEY) {
    return false;
  }

  const expected = crypto
    .createHmac('sha512', process.env.PAYSTACK_SECRET_KEY)
    .update(req.rawBody)
    .digest('hex');

  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function handleChargeSuccess(data) {
  const found = await pool.query(
    'SELECT id, booking_id, amount_kobo, status FROM payments WHERE reference = $1',
    [data.reference]
  );
  const payment = found.rows[0];

  if (!payment) {
    console.warn('Webhook for unknown payment reference:', data.reference);
    return;
  }
  if (payment.status === 'success') {
    return;
  }
  if (Number(data.amount) !== Number(payment.amount_kobo) || data.currency !== 'NGN') {
    console.warn('Webhook amount does not match for reference:', data.reference);
    return;
  }

  await pool.query(
    `UPDATE payments
     SET status = 'success', paystack_transaction_id = $2, paid_at = now()
     WHERE id = $1`,
    [payment.id, data.id ?? null]
  );

  try {
    await pool.query(
      `UPDATE bookings SET status = 'confirmed', hold_expires_at = NULL
       WHERE id = $1 AND status IN ('pending', 'expired')`,
      [payment.booking_id]
    );
  } catch (err) {
    if (err.code === '23P01') {
      console.warn('Paid, but the time was taken. Refund needed for:', data.reference);
      return;
    }
    throw err;
  }
}

router.post('/webhooks/paystack', async (req, res) => {
  if (!signatureIsValid(req)) {
    return res.status(401).json({ error: 'Invalid signature' });
  }

  const event = req.body;
  const reference = event && event.data && event.data.reference;

  if (!event || !event.event || !reference) {
    return res.status(200).json({ received: true });
  }

  const eventKey = `${event.event}:${reference}`;

  try {
    const inserted = await pool.query(
      `INSERT INTO webhook_events (event_key, event_type, payload)
       VALUES ($1, $2, $3)
       ON CONFLICT (event_key) DO NOTHING
       RETURNING id`,
      [eventKey, event.event, event]
    );

    let eventId;
    if (inserted.rows[0]) {
      eventId = inserted.rows[0].id;
    } else {
      const existing = await pool.query(
        'SELECT id, processed_at FROM webhook_events WHERE event_key = $1',
        [eventKey]
      );
      if (existing.rows[0].processed_at) {
        return res.status(200).json({ received: true, duplicate: true });
      }
      eventId = existing.rows[0].id;
    }

    if (event.event === 'charge.success') {
      await handleChargeSuccess(event.data);
    }

    await pool.query('UPDATE webhook_events SET processed_at = now() WHERE id = $1', [
      eventId,
    ]);
    res.status(200).json({ received: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

module.exports = router;