require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const pool = require('./db');

const app = express();
app.use(cors());
app.use(
  express.json({
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);

app.use('/api/auth', require('./routes/auth'));
app.use('/api/businesses', require('./routes/businesses'));
app.use('/api', require('./routes/services'));
app.use('/api', require('./routes/hours'));
app.use('/api', require('./routes/availability'));
app.use('/api', require('./routes/bookings'));
app.use('/api', require('./routes/payments'));
app.use('/api', require('./routes/webhooks'));
app.use('/api', require('./routes/dashboard'));
app.use('/api', require('./routes/cancellations'));
app.use('/api', require('./routes/payout'));

app.get('/api/health', async (req, res) => {
  try {
    const result = await pool.query('SELECT now() AS time');
    res.json({ status: 'ok', database: 'connected', time: result.rows[0].time });
  } catch (err) {
    console.error(err);
    res.status(500).json({ status: 'error', database: 'disconnected' });
  }
});

// In production, serve the built React app from the same server
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  // Any page that is not an API call gets the React app, so links like /b/glow-salon work on refresh
  app.get(/^\/(?!api\/).*/, (req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

module.exports = app;