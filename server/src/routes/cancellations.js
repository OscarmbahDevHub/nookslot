const express = require('express');
const pool = require('../db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

const PAYSTACK_URL = 'https://api.paystack.co';
const FREE_CANCEL_HOURS = 24;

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

// The business owner, or the logged-in customer who made the booking, can cancel
router.post('/bookings/:id/cancel', requireAuth, async (req, res) => {
  try {
    const found = await pool.query(
      `SELECT b.id, b.status, b.starts_at, b.customer_id, bus.owner_id
       FROM bookings b
       JOIN businesses bus ON bus.id = b.business_id
       WHERE b.id = $1`,
      [req.params.id]
    );
    const booking = found.rows[0];

    const isOwner = booking && booking.owner_id === req.user.id;
    const isCustomer = booking && booking.customer_id && booking.customer_id === req.user.id;

    if (!booking || (!isOwner && !isCustomer)) {
      return res.status(404).json({ error: 'Booking not found' });
    }
    if (!['pending', 'confirmed'].includes(booking.status)) {
      return res.status(409).json({ error: 'This booking cannot be cancelled' });
    }
    if (new Date(booking.starts_at) <= new Date()) {
      return res.status(409).json({ error: 'This booking has already started' });
    }

    // Claim the cancellation first, so a double click cannot refund twice
    const claimed = await pool.query(
      `UPDATE bookings SET status = 'cancelled', hold_expires_at = NULL
       WHERE id = $1 AND status IN ('pending', 'confirmed')
       RETURNING id`,
      [booking.id]
    );
    if (!claimed.rows[0]) {
      return res.status(409).json({ error: 'This booking was already cancelled' });
    }

    // A checkout that was started but never paid is no longer needed
    await pool.query(
      "UPDATE payments SET status = 'failed' WHERE booking_id = $1 AND status = 'initiated'",
      [booking.id]
    );

    const paid = await pool.query(
      `SELECT id, reference, amount_kobo FROM payments
       WHERE booking_id = $1 AND status = 'success' LIMIT 1`,
      [booking.id]
    );
    const payment = paid.rows[0];

    if (!payment) {
      return res.json({ booking_id: booking.id, status: 'cancelled', refund: 'not_needed' });
    }

    const hoursLeft = (new Date(booking.starts_at).getTime() - Date.now()) / 3600000;
    const refundAllowed = isOwner || hoursLeft >= FREE_CANCEL_HOURS;

    if (!refundAllowed) {
      return res.json({
        booking_id: booking.id,
        status: 'cancelled',
        refund: 'none',
        message: `Cancelled less than ${FREE_CANCEL_HOURS} hours before the booking, so the deposit is kept.`,
      });
    }

    try {
      await paystack('/refund', {
        method: 'POST',
        body: JSON.stringify({ transaction: payment.reference }),
      });
    } catch (err) {
      console.error('Refund failed:', err.message);
      // Put the booking back, because the customer has not been refunded
      await pool
        .query("UPDATE bookings SET status = 'confirmed' WHERE id = $1 AND status = 'cancelled'", [
          booking.id,
        ])
        .catch((e) => console.error('Needs manual attention, booking', booking.id, e.message));
      return res.status(502).json({ error: 'Refund failed, so the booking was not cancelled' });
    }

    await pool.query("UPDATE payments SET status = 'refunded' WHERE id = $1", [payment.id]);

    res.json({
      booking_id: booking.id,
      status: 'cancelled',
      refund: 'full',
      refund_naira: Number(payment.amount_kobo) / 100,
      message: 'Refund requested. It can take a few days to reach the customer.',
    });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid id' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

module.exports = router;