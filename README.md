# Nookslot

[![CI](https://github.com/OscarmbahDevHub/nookslot/actions/workflows/ci.yml/badge.svg)](https://github.com/OscarmbahDevHub/nookslot/actions/workflows/ci.yml)

Multi-business booking platform with Paystack payments. Businesses such as salons, clinics and tutors get their own booking page. Customers pick a time, pay a deposit online and get a printable receipt. Owners manage services, opening hours, bookings, refunds and payouts from a dashboard.

**Live demo:** [nookslot.onrender.com](https://nookslot.onrender.com)

**Stack:** React (Vite) · Node.js / Express · PostgreSQL · Paystack

## Try the live demo

**As a customer**

1. Open [nookslot.onrender.com/b/demo-salon](https://nookslot.onrender.com/b/demo-salon), pick a service, a date and a time, and fill in the form.
2. Pay on Paystack's checkout page with the **test card** `4084 0840 8408 4081`, any future expiry date and CVV `408`. If it asks for a PIN or OTP, use `0000` or `123456`. Test mode is on, so no real money moves.
3. You return to a confirmation page with a printable receipt.

**As the business owner**

Open [nookslot.onrender.com/login](https://nookslot.onrender.com/login) and click **Try the demo (no sign-up needed)**. You are logged in to a shared owner account for "Demo Salon", with sample services, opening hours and bookings. Look around the dashboard, the Services, Opening hours and Payouts tabs, and try cancelling a booking.

You can also sign up for your own owner account and build a business from scratch.

Notes about the demo:

- The demo owner account is shared, so anything you change is visible to other visitors. Its sample data is reset from time to time.
- Cancelling a sample booking does not call Paystack, because the sample payments are not real.
- It runs on free hosting. If nobody has visited for a while, the first page load can take about a minute while the server wakes up.

## Screenshots

| Booking page | Receipt |
| --- | --- |
| ![Booking page with time slots and booking form](docs/screenshots/booking.png) | ![Booking confirmation and receipt](docs/screenshots/receipt.png) |

| Owner dashboard | Payouts |
| --- | --- |
| ![Owner dashboard with revenue and bookings](docs/screenshots/dashboard.png) | ![Payout bank account settings](docs/screenshots/payouts.png) |

## Features

**Customers**
- Browse a business's services and prices
- See free time slots for any date, calculated from opening hours and existing bookings
- Book as a guest, with a 15-minute hold on the chosen time while paying
- Pay the deposit through Paystack and get a printable receipt

**Business owners**
- Sign up, log in and create a business with its own booking address
- Add and remove services (price, duration, deposit percentage)
- Set weekly opening hours
- Dashboard with revenue, upcoming bookings and a filterable bookings list
- Cancel a booking and refund the deposit through Paystack
- Connect a bank account to receive payouts; the platform keeps a 5% commission through Paystack split payments

## How a payment works

1. The customer picks a service and a free time. The server creates a `pending` booking and holds the slot for 15 minutes.
2. The server starts a Paystack transaction (with the business's subaccount, if it has one) and redirects the customer to Paystack's checkout page.
3. After paying, the customer returns to the app. The server asks Paystack whether the payment really succeeded and checks that the amount matches, then marks the booking `confirmed`.
4. Paystack also sends a signed webhook. This confirms the booking even if the customer closes the tab before returning.

## Design decisions

- **No double bookings.** A PostgreSQL exclusion constraint (`btree_gist`) rejects overlapping `pending` or `confirmed` bookings for the same business, so two customers can never get the same slot, even with simultaneous requests.
- **Money in kobo.** Amounts are stored as integers in kobo, the unit Paystack uses, to avoid rounding errors. The API converts to naira for display.
- **Webhook safety.** Each webhook's HMAC-SHA512 signature is checked against the raw request body. Events are stored with a unique key, so a retried webhook never confirms a booking twice.
- **Never trust the redirect alone.** Payments are verified with Paystack and the amount is compared with what the server expected.
- **Refunds cannot fail silently.** A booking is only cancelled for good if Paystack accepts the refund; otherwise it goes back to `confirmed`.
- **Abandoned checkouts free their slot.** Unpaid holds expire after 15 minutes and stop blocking the time.
- **Time zones.** Opening hours and slots are calculated in each business's time zone by PostgreSQL.
- **Ownership checks.** An owner can only read or change their own business, services, hours and bookings. Another owner's ids return `404`.
- **Safe demo account.** The shared demo owner has a random password that nobody knows; the one-click button is the only way in. Re-running the seed script rebuilds the demo data without touching anyone else's.

## Deployment

The live demo runs as a single web service that serves both the API and the built React app, so there is one address and no cross-origin setup.

- **App:** [Render](https://render.com) free web service
- **Database:** [Neon](https://neon.com) free PostgreSQL
- **Build command:** `npm install --include=dev --prefix client && npm run build --prefix client && npm install --prefix server`
- **Start command:** `node server/src/index.js`

Environment variables set on the host:

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `production`, which makes Express serve the React build |
| `DATABASE_URL` | Connection string of the hosted PostgreSQL database |
| `JWT_SECRET` | Long random string used to sign login tokens |
| `PAYSTACK_SECRET_KEY` | Paystack secret key (test key for the demo) |
| `CLIENT_URL` | The public address of the app, where Paystack sends customers after paying |

The Paystack **Test Webhook URL** is set to `https://nookslot.onrender.com/api/webhooks/paystack`.

## Getting started locally

### Prerequisites

- Node.js 20 or newer
- PostgreSQL 14 or newer
- A free [Paystack](https://paystack.com) account (use **Test mode** and your test keys)

### 1. Database

```
createdb nookslot
psql -d nookslot -f server/db/schema.sql
psql -d nookslot -f server/db/002_payouts.sql
```

### 2. Server

```
cd server
npm install
```

Copy `server/.env.example` to `server/.env` and fill in your own values, then:

```
npm run dev
```

The API runs on `http://localhost:5000`. Check it at `http://localhost:5000/api/health`.

To create the sample "Demo Salon" account with its services and bookings, run this from the `server` folder (it can be run again at any time to reset the sample data):

```
npm run seed:demo
```

### 3. Client

```
cd client
npm install
npm run dev
```

The app runs on `http://localhost:5173`. Vite proxies `/api` requests to the server.

### 4. Try it

1. Open `/login` and click **Try the demo**, or choose **Sign up** to create your own owner account.
2. With your own account: create your business, then add a service and opening hours.
3. Open your booking page (`/b/your-business-address`), book a time and pay.

Paystack test card: `4084 0840 8408 4081`, any future expiry, CVV `408` (see Paystack's test payments page, as these can change).

For payouts in test mode, Zenith Bank with account number `1000000001` was accepted when this project was built.

### Testing webhooks locally

Paystack can't reach `localhost`, so use a tunnel such as Cloudflare Tunnel:

```
cloudflared tunnel --url http://localhost:5000
```

Then set the **Test Webhook URL** in your Paystack dashboard (Settings, then API Keys & Webhooks) to:

```
https://YOUR-TUNNEL-ADDRESS/api/webhooks/paystack
```

The tunnel address changes each time you restart it.

## Running the tests

The server has 52 automated tests, using Node's built-in test runner and Supertest. They run against a separate database so your real data is never touched.

```
createdb nookslot_test
psql -d nookslot_test -f server/db/schema.sql
psql -d nookslot_test -f server/db/002_payouts.sql
```

Add `TEST_DATABASE_URL` to `server/.env` (the database name must end in `_test`, because the tests wipe it), then:

```
cd server
npm test
```

What is covered:

- **Webhooks:** missing, wrong and tampered signatures are rejected; a valid event confirms a booking once; repeats are ignored; wrong amounts and unknown payments change nothing
- **Bookings:** double bookings and overlaps are blocked; back-to-back bookings work; opening hours, past times and guest details are enforced; unpaid holds expire and free their slot
- **Auth:** passwords are hashed and never returned; duplicate emails and weak passwords are rejected; unknown roles become customers; errors do not reveal which emails exist
- **Ownership:** one owner cannot read or change another owner's business, services, hours, bookings, revenue, payout account or cancellations
- **Demo account:** seeding is repeatable and does not duplicate data or touch other owners; the demo login works only after seeding and exposes no password hash; the demo owner cannot see other owners' data
- **Refunds:** cancelling a real paid booking asks Paystack for the refund; a refused refund leaves the booking confirmed; cancelling a sample demo booking never calls Paystack (Paystack is replaced by a fake in these tests, so they need no internet)

GitHub Actions runs the same tests against a fresh PostgreSQL database, and builds the React app, on every push.

## API overview

| Area | Endpoints |
| --- | --- |
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/demo`, `GET /api/auth/me` |
| Businesses | `POST /api/businesses`, `GET /api/businesses/mine`, `GET /api/businesses/:slug` |
| Services | `POST /api/businesses/:businessId/services`, `GET /api/businesses/:slug/services`, `PUT /api/services/:id` |
| Opening hours | `PUT /api/businesses/:businessId/working-hours`, `GET /api/businesses/:slug/working-hours` |
| Availability | `GET /api/businesses/:slug/availability?date=YYYY-MM-DD&service_id=...` |
| Bookings | `POST /api/businesses/:slug/bookings`, `POST /api/bookings/:id/pay`, `POST /api/bookings/:id/cancel` |
| Payments | `GET /api/payments/verify?reference=...`, `POST /api/webhooks/paystack` |
| Dashboard | `GET /api/businesses/:businessId/bookings`, `GET /api/businesses/:businessId/summary` |
| Payouts | `GET /api/banks`, `GET` and `PUT /api/businesses/:businessId/payout` |

## Project structure

```
nookslot/
  .github/workflows/     CI: tests and client build
  client/                React app
    src/
      components/        dashboard panels, logo
      pages/             home, booking, payment confirmation, login, dashboard
  server/                Express API
    db/                  schema.sql and migrations
    scripts/             seed-demo.js (sample data for the demo account)
    src/
      app.js             Express app (also serves the React build in production)
      index.js           starts the server
      routes/            auth, businesses, services, hours, availability,
                         bookings, payments, webhooks, dashboard,
                         cancellations, payout
      middleware/        login and role checks
      lib/               Paystack helper, demo account constant
    tests/               automated tests
  docs/screenshots/      images used in this README
```

## Known limitations

- The demo runs on free hosting, so the first visit after a quiet period takes about a minute while the server wakes up.
- The shared demo account's data is reset by hand, not on a schedule.
- Refunds are marked `refunded` when Paystack accepts the request. The final refund result is not tracked yet.
- No confirmation emails yet.
- Tests cover the server only; the React app has no automated tests yet.
- Paystack is replaced by a fake in the refund tests. Payment start, verification and real refunds were tested by hand in Paystack's test mode.
- Customers have no login-based booking history. They book as guests, although the API supports customer accounts.
- Runs against Paystack test mode only. Real payouts would need verified bank details.

## Roadmap

- Confirmation emails
- Refund webhook handling
- Monthly subscription plans