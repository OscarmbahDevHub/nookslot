const { Pool } = require('pg');
require('dotenv').config();

// Clean up common copy-paste slips: spaces and surrounding quotes
const raw = (process.env.DATABASE_URL || '').trim().replace(/^['"]|['"]$/g, '');

if (process.env.NODE_ENV === 'production') {
  if (!raw) {
    throw new Error('DATABASE_URL is missing or empty. Set it in the hosting dashboard.');
  }
  try {
    const url = new URL(raw);
    // Log only the protocol, host and database name, never the password
    console.log(`Database: ${url.protocol}//${url.hostname}${url.pathname}`);
  } catch {
    throw new Error(
      'DATABASE_URL is not a valid connection string. It should start with postgresql://'
    );
  }
}

const pool = new Pool({ connectionString: raw || undefined });

module.exports = pool;