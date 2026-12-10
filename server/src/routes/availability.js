const express = require('express');
const pool = require('../db');

const router = express.Router();

const SLOT_STEP_MINUTES = 30;

function isValidDate(text) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}

router.get('/businesses/:slug/availability', async (req, res) => {
  const { date, service_id } = req.query;

  if (!date || !service_id) {
    return res.status(400).json({ error: 'date (YYYY-MM-DD) and service_id are required' });
  }
  if (!isValidDate(date)) {
    return res.status(400).json({ error: 'date must look like 2026-12-11' });
  }

  try {
    const bizResult = await pool.query(
      'SELECT id, timezone FROM businesses WHERE slug = $1',
      [req.params.slug]
    );
    const business = bizResult.rows[0];
    if (!business) {
      return res.status(404).json({ error: 'Business not found' });
    }

    const svcResult = await pool.query(
      `SELECT id, name, duration_minutes FROM services
       WHERE id = $1 AND business_id = $2 AND is_active = TRUE`,
      [service_id, business.id]
    );
    const service = svcResult.rows[0];
    if (!service) {
      return res.status(404).json({ error: 'Service not found' });
    }

    // Opening windows for that weekday, converted to real moments in the business timezone
    const windowsResult = await pool.query(
      `SELECT timezone($2::text, ($1::date + opens_at))  AS opens,
              timezone($2::text, ($1::date + closes_at)) AS closes
       FROM working_hours
       WHERE business_id = $3
         AND day_of_week = EXTRACT(DOW FROM $1::date)::int
       ORDER BY opens_at`,
      [date, business.timezone, business.id]
    );
    const windows = windowsResult.rows;

    const base = {
      date,
      timezone: business.timezone,
      service: { id: service.id, name: service.name, duration_minutes: service.duration_minutes },
    };

    if (windows.length === 0) {
      return res.json({ ...base, closed: true, slots: [] });
    }

    // Bookings that already take up time that day
    const dayStart = windows[0].opens;
    const dayEnd = windows[windows.length - 1].closes;
    const busyResult = await pool.query(
      `SELECT starts_at, ends_at FROM bookings
       WHERE business_id = $1
         AND starts_at < $3
         AND ends_at > $2
         AND (
           status = 'confirmed'
           OR (status = 'pending' AND (hold_expires_at IS NULL OR hold_expires_at > now()))
         )`,
      [business.id, dayStart, dayEnd]
    );
    const busy = busyResult.rows;

    const durationMs = service.duration_minutes * 60000;
    const stepMs = SLOT_STEP_MINUTES * 60000;
    const now = Date.now();
    const timeLabel = new Intl.DateTimeFormat('en-GB', {
      timeZone: business.timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    const slots = [];
    for (const w of windows) {
      for (let t = w.opens.getTime(); t + durationMs <= w.closes.getTime(); t += stepMs) {
        const end = t + durationMs;
        if (t <= now) continue;
        const clash = busy.some(
          (b) => b.starts_at.getTime() < end && b.ends_at.getTime() > t
        );
        if (clash) continue;
        slots.push({
          start: new Date(t).toISOString(),
          end: new Date(end).toISOString(),
          label: timeLabel.format(new Date(t)),
        });
      }
    }

    res.json({ ...base, closed: false, slots });
  } catch (err) {
    if (err.code === '22P02') {
      return res.status(400).json({ error: 'Invalid id' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  }
});

module.exports = router;