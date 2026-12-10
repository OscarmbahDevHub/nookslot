const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

function handleError(err, res) {
  if (err.code === '22P02') {
    return res.status(400).json({ error: 'Invalid id' });
  }
  if (err.code === '23514') {
    return res.status(400).json({ error: 'One of the values is not allowed' });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
}

function toService(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    duration_minutes: row.duration_minutes,
    price_naira: Number(row.price_kobo) / 100,
    deposit_percent: row.deposit_percent,
    is_active: row.is_active,
  };
}

// Owner adds a service to one of their businesses
router.post(
  '/businesses/:businessId/services',
  requireAuth,
  requireRole('owner'),
  async (req, res) => {
    const { name, description, duration_minutes, price_naira, deposit_percent } = req.body;

    if (!name || !duration_minutes || price_naira === undefined) {
      return res
        .status(400)
        .json({ error: 'name, duration_minutes and price_naira are required' });
    }
    if (!Number.isInteger(duration_minutes) || duration_minutes <= 0) {
      return res.status(400).json({ error: 'duration_minutes must be a whole number above 0' });
    }
    if (typeof price_naira !== 'number' || price_naira < 0) {
      return res.status(400).json({ error: 'price_naira must be a number, 0 or more' });
    }
    const deposit = deposit_percent === undefined ? 100 : deposit_percent;
    if (!Number.isInteger(deposit) || deposit < 1 || deposit > 100) {
      return res.status(400).json({ error: 'deposit_percent must be between 1 and 100' });
    }

    try {
      const owned = await pool.query(
        'SELECT id FROM businesses WHERE id = $1 AND owner_id = $2',
        [req.params.businessId, req.user.id]
      );
      if (!owned.rows[0]) {
        return res.status(404).json({ error: 'Business not found' });
      }

      const result = await pool.query(
        `INSERT INTO services
           (business_id, name, description, duration_minutes, price_kobo, deposit_percent)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          req.params.businessId,
          name.trim(),
          description || null,
          duration_minutes,
          Math.round(price_naira * 100),
          deposit,
        ]
      );
      res.status(201).json(toService(result.rows[0]));
    } catch (err) {
      handleError(err, res);
    }
  }
);

// Anyone can see a business's active services
router.get('/businesses/:slug/services', async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT s.*
       FROM services s
       JOIN businesses b ON b.id = s.business_id
       WHERE b.slug = $1 AND s.is_active = TRUE
       ORDER BY s.price_kobo`,
      [req.params.slug]
    );
    res.json(result.rows.map(toService));
  } catch (err) {
    handleError(err, res);
  }
});

// Owner edits a service (send only the fields to change; is_active false hides it)
router.put('/services/:id', requireAuth, requireRole('owner'), async (req, res) => {
  const { name, description, duration_minutes, price_naira, deposit_percent, is_active } =
    req.body;

  const priceKobo = price_naira === undefined ? null : Math.round(price_naira * 100);

  try {
    const result = await pool.query(
      `UPDATE services s
       SET name = COALESCE($1, s.name),
           description = COALESCE($2, s.description),
           duration_minutes = COALESCE($3, s.duration_minutes),
           price_kobo = COALESCE($4, s.price_kobo),
           deposit_percent = COALESCE($5, s.deposit_percent),
           is_active = COALESCE($6, s.is_active)
       FROM businesses b
       WHERE s.id = $7 AND s.business_id = b.id AND b.owner_id = $8
       RETURNING s.*`,
      [
        name ?? null,
        description ?? null,
        duration_minutes ?? null,
        priceKobo,
        deposit_percent ?? null,
        is_active ?? null,
        req.params.id,
        req.user.id,
      ]
    );
    if (!result.rows[0]) {
      return res.status(404).json({ error: 'Service not found' });
    }
    res.json(toService(result.rows[0]));
  } catch (err) {
    handleError(err, res);
  }
});

module.exports = router;