const express = require('express');
const pool = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

function makeSlug(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// Owner creates a business
router.post('/', requireAuth, requireRole('owner'), async (req, res) => {
  const { name, slug } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'name is required' });
  }

  const finalSlug = makeSlug(slug || name);
  if (finalSlug.length < 3) {
    return res.status(400).json({ error: 'slug must be at least 3 characters' });
  }

  try {
    const result = await pool.query(
      `INSERT INTO businesses (owner_id, slug, name)
       VALUES ($1, $2, $3)
       RETURNING id, slug, name, timezone, created_at`,
      [req.user.id, finalSlug, name.trim()]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'That booking address is already taken' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

// Owner lists their own businesses
router.get('/mine', requireAuth, requireRole('owner'), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, slug, name, timezone, created_at
       FROM businesses WHERE owner_id = $1 ORDER BY created_at DESC`,
      [req.user.id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

// Anyone can view a business page by its slug
router.get('/:slug', async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, slug, name, timezone FROM businesses WHERE slug = $1',
      [req.params.slug]
    );
    if (!result.rows[0]) {
      return res.status(404).json({ error: 'Business not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

module.exports = router;