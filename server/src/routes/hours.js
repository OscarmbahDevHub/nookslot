const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const TIME_FORMAT = /^([01]\d|2[0-3]):[0-5]\d$/;

// Owner sets the full weekly schedule (replaces the old one)
router.put(
  '/businesses/:businessId/working-hours',
  requireAuth,
  requireRole('owner'),
  async (req, res) => {
    const { hours } = req.body;

    if (!Array.isArray(hours) || hours.length === 0) {
      return res.status(400).json({ error: 'hours must be a list with at least one day' });
    }

    for (const h of hours) {
      if (!Number.isInteger(h.day_of_week) || h.day_of_week < 0 || h.day_of_week > 6) {
        return res.status(400).json({ error: 'day_of_week must be 0 (Sunday) to 6 (Saturday)' });
      }
      if (!TIME_FORMAT.test(h.opens_at) || !TIME_FORMAT.test(h.closes_at)) {
        return res.status(400).json({ error: 'times must look like 09:00' });
      }
      if (h.closes_at <= h.opens_at) {
        return res.status(400).json({ error: 'closes_at must be later than opens_at' });
      }
    }

    const client = await pool.connect();
    try {
      const owned = await client.query(
        'SELECT id FROM businesses WHERE id = $1 AND owner_id = $2',
        [req.params.businessId, req.user.id]
      );
      if (!owned.rows[0]) {
        return res.status(404).json({ error: 'Business not found' });
      }

      await client.query('BEGIN');
      await client.query('DELETE FROM working_hours WHERE business_id = $1', [
        req.params.businessId,
      ]);
      for (const h of hours) {
        await client.query(
          `INSERT INTO working_hours (business_id, day_of_week, opens_at, closes_at)
           VALUES ($1, $2, $3, $4)`,
          [req.params.businessId, h.day_of_week, h.opens_at, h.closes_at]
        );
      }
      await client.query('COMMIT');

      res.json({ message: 'Working hours saved', days: hours.length });
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      if (err.code === '22P02') {
        return res.status(400).json({ error: 'Invalid id' });
      }
      console.error(err);
      res.status(500).json({ error: 'Something went wrong' });
    } finally {
      client.release();
    }
  }
);

// Anyone can see a business's opening hours
router.get('/businesses/:slug/working-hours', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT w.day_of_week, w.opens_at, w.closes_at
       FROM working_hours w
       JOIN businesses b ON b.id = w.business_id
       WHERE b.slug = $1
       ORDER BY w.day_of_week, w.opens_at`,
      [req.params.slug]
    );
    res.json(
      result.rows.map((r) => ({
        day_of_week: r.day_of_week,
        opens_at: r.opens_at.slice(0, 5),
        closes_at: r.closes_at.slice(0, 5),
      }))
    );
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

module.exports = router;