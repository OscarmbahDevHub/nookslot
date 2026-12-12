const express = require('express');
const crypto = require('crypto');
const pool = require('../db');

const router = express.Router();

const PAYSTACK_URL = 'https://api.paystack.co';
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

async function paystack(path, options = {}) {
  const response = await fetch(`${PAYSTACK_URL}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
      'Content-Type': 'application/json',
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.status === false) {
    throw new Error(body.message || `Paystack error ${response.status}`);
  }
  return body.data;
}

async function getReceipt(bookingId, reference) {
  const result = await pool.query(
    `SELECT b.id, b.status, b.starts_at, b.ends_at, b.total_kobo, b.deposit_kobo,
            COALESCE(b.guest_name, u.full_name) AS customer_name,
            s.name AS service_name,
            bus.name AS business_name, bus.slug AS business_slug, bus.timezone,
            p.reference, p.amount_kobo AS paid_kobo, p.paid_at
     FROM bookings b
     JOIN services s ON s.id = b.service_id
     JOIN businesses bus ON bus.id = b.business_id
     LEFT JOIN users u ON u.id = b.customer_id
     LEFT JOIN payments p ON p.reference = $2
     WHERE b.id = $1`,
    [bookingId, reference]
  );
  const r = result.rows[0];
  if (!r) return null;

  const total = Number(r.total_kobo);
  const paid = Number(r.paid_kobo || 0);

  return {
    id: r.id,
    status: r.status,
    customer_name: r.customer_name,
    service_name: r.service_name,
    business_name: r.business_name,
    business_slug: r.business_slug,
    timezone: r.timezone,
    starts_at: r.starts_at,
    ends_at: r.ends_at,
    total_naira: total / 100,
    paid_naira: paid / 100,
    balance_naira: (total - paid) / 100,
    reference: r.reference,
    paid_at: r.paid_at,
  };
}

// Start a payment for a pending booking
router.post('/bookings/:id/pay', async (req, res) => {
  if (!process.env.PAYSTACK_SECRET_KEY) {
    return res.status(500).json({ error: 'Payments are not configured' });
  }

  try {
    const result = await pool.query(
      `SELECT b.id, b.status, b.deposit_kobo, b.hold_expires_at,
              COALESCE(b.guest_email, u.email) AS email
       FROM bookings b
       LEFT JOIN users u ON u.id = b.customer_id
       WHERE b.id = $1`,
      [req.params.id]
    );
    const booking = result.rows[0];

    if (!booking) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    if (booking.status !== 'pending') {
      return res.status(409).json({ error: 'This booking can no longer be paid for' });
    }
    if (booking.hold_expires_at && new Date(booking.hold_expires_at) < new Date()) {
      return res.status(409).json({ error: 'Your hold has expired. Please pick a time again' });
    }

    const amountKobo = Number(booking.deposit_kobo);
    if (amountKobo <= 0) {
      return res.status(400).json({ error: 'Nothing to pay for this booking' });
    }

    const reference = `NS-${crypto.randomBytes(8).toString('hex')}`;

    await pool.query(
      'INSERT INTO payments (booking_id, reference, amount_kobo) VALUES ($1, $2, $3)',
      [booking.id, reference, amountKobo]
    );

    try {
      const data = await paystack('/transaction/initialize', {
        method: 'POST',
        body: JSON.stringify({
          email: booking.email,
          amount: amountKobo,
          reference,
          currency: 'NGN',
          callback_url: `${CLIENT_URL}/payment/complete`,
          metadata: { booking_id: booking.id },
        }),
      });

      res.json({
        reference,
        authorization_url: data.authorization_url,
        amount_naira: amountKobo / 100,
      });
    } catch (err) {
      await pool.query("UPDATE payments SET status = 'failed' WHERE reference = $1", [
        reference,
      ]);
      console.error(err.message);
      res.status(502).json({ error: 'Could not start payment' });
    }
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid id' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

// Check a payment with Paystack and confirm the booking.
// The React page calls this after Paystack sends the customer back with ?reference=...
router.get('/payments/verify', async (req, res) => {
  const { reference } = req.query;

  if (!reference) {
    return res.status(400).json({ error: 'reference is required' });
  }

  try {
    const found = await pool.query(
      'SELECT id, booking_id, amount_kobo, status FROM payments WHERE reference = $1',
      [reference]
    );
    const payment = found.rows[0];

    if (!payment) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    if (payment.status === 'success') {
      return res.json({
        payment: 'success',
        booking: await getReceipt(payment.booking_id, reference),
      });
    }

    const data = await paystack(`/transaction/verify/${encodeURIComponent(reference)}`);

    if (data.status !== 'success') {
      return res.json({ payment: data.status, message: 'Payment was not completed' });
    }

    if (Number(data.amount) !== Number(payment.amount_kobo) || data.currency !== 'NGN') {
      return res.status(400).json({ error: 'Payment amount does not match the booking' });
    }

    await pool.query(
      `UPDATE payments
       SET status = 'success', paystack_transaction_id = $2, paid_at = now()
       WHERE id = $1`,
      [payment.id, data.id]
    );

    try {
      await pool.query(
        `UPDATE bookings SET status = 'confirmed', hold_expires_at = NULL
         WHERE id = $1 AND status IN ('pending', 'expired')`,
        [payment.booking_id]
      );
    } catch (err) {
      if (err.code === '23P01') {
        return res.status(409).json({
          payment: 'success',
          error: 'Payment received, but the time was taken by someone else. A refund is needed.',
        });
      }
      throw err;
    }

    res.json({
      payment: 'success',
      booking: await getReceipt(payment.booking_id, reference),
    });
  } catch (err) {
    console.error(err.message);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

module.exports = router;