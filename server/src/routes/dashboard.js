const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const VALID_STATUSES = ['pending', 'confirmed', 'cancelled', 'completed', 'expired'];

async function getOwnedBusiness(businessId, ownerId) {
  const result = await pool.query(
    'SELECT id, name, timezone FROM businesses WHERE id = $1 AND owner_id = $2',
    [businessId, ownerId]
  );
  return result.rows[0];
}

function handleError(err, res) {
  if (err.code === '22P02') {
    return res.status(400).json({ error: 'Invalid id' });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
}

// Owner sees the bookings of their business, newest first
// Optional filters: ?status=confirmed  and  ?date=2026-12-14
router.get(
  '/businesses/:businessId/bookings',
  requireAuth,
  requireRole('owner'),
  async (req, res) => {
    const { status, date } = req.query;

    if (status && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Unknown status' });
    }
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'date must look like 2026-12-14' });
    }

    try {
      const business = await getOwnedBusiness(req.params.businessId, req.user.id);
      if (!business) {
        return res.status(404).json({ error: 'Business not found' });
      }

      const result = await pool.query(
        `SELECT b.id, b.status, b.starts_at, b.ends_at, b.total_kobo, b.deposit_kobo,
                COALESCE(b.guest_name, u.full_name) AS customer_name,
                COALESCE(b.guest_email, u.email)    AS customer_email,
                b.guest_phone                       AS customer_phone,
                s.name                              AS service_name,
                p.status                            AS payment_status
         FROM bookings b
         JOIN services s ON s.id = b.service_id
         LEFT JOIN users u ON u.id = b.customer_id
         LEFT JOIN LATERAL (
           SELECT status FROM payments
           WHERE booking_id = b.id
           ORDER BY (status = 'success') DESC, created_at DESC
           LIMIT 1
         ) p ON TRUE
         WHERE b.business_id = $1
           AND ($2::booking_status IS NULL OR b.status = $2::booking_status)
           AND ($3::date IS NULL OR (b.starts_at AT TIME ZONE $4::text)::date = $3::date)
         ORDER BY b.starts_at DESC
         LIMIT 100`,
        [business.id, status || null, date || null, business.timezone]
      );

      res.json(
        result.rows.map((r) => ({
          id: r.id,
          status: r.status,
          customer_name: r.customer_name,
          customer_email: r.customer_email,
          customer_phone: r.customer_phone,
          service_name: r.service_name,
          starts_at: r.starts_at,
          ends_at: r.ends_at,
          total_naira: Number(r.total_kobo) / 100,
          deposit_naira: Number(r.deposit_kobo) / 100,
          payment_status: r.payment_status || 'none',
        }))
      );
    } catch (err) {
      handleError(err, res);
    }
  }
);

// Owner sees revenue and booking counts
router.get(
  '/businesses/:businessId/summary',
  requireAuth,
  requireRole('owner'),
  async (req, res) => {
    try {
      const business = await getOwnedBusiness(req.params.businessId, req.user.id);
      if (!business) {
        return res.status(404).json({ error: 'Business not found' });
      }

      const money = await pool.query(
        `SELECT
           COALESCE(SUM(p.amount_kobo) FILTER (
             WHERE (p.paid_at AT TIME ZONE $2::text)::date = (now() AT TIME ZONE $2::text)::date
           ), 0) AS today_kobo,
           COALESCE(SUM(p.amount_kobo), 0) AS total_kobo
         FROM payments p
         JOIN bookings b ON b.id = p.booking_id
         WHERE b.business_id = $1 AND p.status = 'success'`,
        [business.id, business.timezone]
      );

      const counts = await pool.query(
        `SELECT
           COUNT(*) FILTER (
             WHERE status = 'confirmed'
               AND (starts_at AT TIME ZONE $2::text)::date = (now() AT TIME ZONE $2::text)::date
           ) AS bookings_today,
           COUNT(*) FILTER (WHERE status = 'confirmed' AND starts_at > now()) AS upcoming_bookings,
           COUNT(*) FILTER (WHERE status = 'pending' AND hold_expires_at > now()) AS pending_holds
         FROM bookings
         WHERE business_id = $1`,
        [business.id, business.timezone]
      );

      res.json({
        business: business.name,
        today_revenue_naira: Number(money.rows[0].today_kobo) / 100,
        total_revenue_naira: Number(money.rows[0].total_kobo) / 100,
        bookings_today: Number(counts.rows[0].bookings_today),
        upcoming_bookings: Number(counts.rows[0].upcoming_bookings),
        pending_holds: Number(counts.rows[0].pending_holds),
      });
    } catch (err) {
      handleError(err, res);
    }
  }
);

module.exports = router;