const express = require('express');
const jwt = require('jsonwebtoken');
const pool = require('../db');

const router = express.Router();

const HOLD_MINUTES = 15;

function toBooking(row) {
  return {
    id: row.id,
    status: row.status,
    service_id: row.service_id,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    total_naira: Number(row.total_kobo) / 100,
    deposit_naira: Number(row.deposit_kobo) / 100,
    hold_expires_at: row.hold_expires_at,
  };
}

// Anyone can book: logged-in customers, or guests who give a name and email
router.post('/businesses/:slug/bookings', async (req, res) => {
  const { service_id, start, guest_name, guest_email, guest_phone } = req.body;

  let customerId = null;
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    try {
      customerId = jwt.verify(header.slice(7), process.env.JWT_SECRET).id;
    } catch (err) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  }

  if (!service_id || !start) {
    return res.status(400).json({ error: 'service_id and start are required' });
  }
  if (!customerId && (!guest_name || !guest_email)) {
    return res
      .status(400)
      .json({ error: 'guest_name and guest_email are required when not logged in' });
  }

  const startDate = new Date(start);
  if (Number.isNaN(startDate.getTime())) {
    return res.status(400).json({ error: 'start must be a valid date and time' });
  }
  if (startDate.getTime() <= Date.now()) {
    return res.status(400).json({ error: 'That time has already passed' });
  }

  const client = await pool.connect();
  try {
    const bizResult = await client.query(
      'SELECT id, timezone FROM businesses WHERE slug = $1',
      [req.params.slug]
    );
    const business = bizResult.rows[0];
    if (!business) {
      return res.status(404).json({ error: 'Business not found' });
    }

    const svcResult = await client.query(
      `SELECT id, duration_minutes, price_kobo, deposit_percent
       FROM services WHERE id = $1 AND business_id = $2 AND is_active = TRUE`,
      [service_id, business.id]
    );
    const service = svcResult.rows[0];
    if (!service) {
      return res.status(404).json({ error: 'Service not found' });
    }

    const endDate = new Date(startDate.getTime() + service.duration_minutes * 60000);
    const startIso = startDate.toISOString();
    const endIso = endDate.toISOString();

    // The slot must sit on the 30-minute grid and inside opening hours
    const fits = await client.query(
      `SELECT 1 FROM working_hours w
       WHERE w.business_id = $1
         AND w.day_of_week = EXTRACT(DOW FROM ($2::timestamptz AT TIME ZONE $3::text))::int
         AND ($2::timestamptz AT TIME ZONE $3::text)::time >= w.opens_at
         AND ($4::timestamptz AT TIME ZONE $3::text)::time <= w.closes_at
         AND ($4::timestamptz AT TIME ZONE $3::text)::date = ($2::timestamptz AT TIME ZONE $3::text)::date
         AND EXTRACT(MINUTE FROM ($2::timestamptz AT TIME ZONE $3::text))::int % 30 = 0
         AND EXTRACT(SECOND FROM ($2::timestamptz AT TIME ZONE $3::text)) = 0
       LIMIT 1`,
      [business.id, startIso, business.timezone, endIso]
    );
    if (!fits.rows[0]) {
      return res.status(400).json({ error: 'That time is outside opening hours' });
    }

    const totalKobo = Number(service.price_kobo);
    const depositKobo = Math.round((totalKobo * service.deposit_percent) / 100);

    await client.query('BEGIN');

    // Free up slots whose unpaid hold has run out
    await client.query(
      `UPDATE bookings SET status = 'expired'
       WHERE business_id = $1 AND status = 'pending' AND hold_expires_at < now()`,
      [business.id]
    );

    const result = await client.query(
      `INSERT INTO bookings
         (business_id, service_id, customer_id, guest_name, guest_email, guest_phone,
          starts_at, ends_at, total_kobo, deposit_kobo, hold_expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
               now() + make_interval(mins => $11::int))
       RETURNING *`,
      [
        business.id,
        service.id,
        customerId,
        guest_name ? guest_name.trim() : null,
        guest_email ? guest_email.toLowerCase().trim() : null,
        guest_phone || null,
        startIso,
        endIso,
        totalKobo,
        depositKobo,
        HOLD_MINUTES,
      ]
    );

    await client.query('COMMIT');
    res.status(201).json(toBooking(result.rows[0]));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    if (err.code === '23P01') {
      return res.status(409).json({ error: 'That time is no longer available' });
    }
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid id' });
    }
    if (err.code === '23503') {
      return res.status(401).json({ error: 'Please log in again' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  } finally {
    client.release();
  }
});

module.exports = router;