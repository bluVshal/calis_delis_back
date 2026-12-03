# Calis Delice International: API

The back end of a demo bakery that takes pre-orders for pickup. Customers
choose items, a pickup day and a half-hour window, then pay. Payment is
simulated in the live demo; with a Stripe test key, the code uses Stripe's
test checkout.

**This is a portfolio project.** The bakery is fictional, nothing is for sale,
no real payment is ever taken, and the database is rebuilt every night.

**Live demo:** https://calis-delis.vercel.app (the API itself runs at
https://calis-delis-back.vercel.app, for example
[/api/health](https://calis-delis-back.vercel.app/api/health) and
[/api/products](https://calis-delis-back.vercel.app/api/products))

This repository is the Node.js API. The React front end lives in
[calis_delis_front](https://github.com/bluVshal/calis_delis_front).

**[Read how it works](docs/HOW-IT-WORKS.md)**, with a diagram and a real example.

## The interesting problem: don't overbook

A pickup window takes a limited number of orders (4), and each item has a
daily batch size (only 4 chocolate celebration cakes a day, for example).
When two customers try to take the last place at the same moment, both can
see one left, and a naive checkout sells it twice.

Here, each checkout runs in one database transaction that:

1. locks the pickup slot's row (`SELECT … FOR UPDATE`),
2. locks each product's row, always in id order, so two checkouts can never
   wait on each other in a circle (a deadlock),
3. only then counts what's already taken and decides.

A second checkout for the same slot or item waits for the first to finish,
then sees its order and is refused with a clear message. In a local test,
10 customers booked the same 4-order window at the same instant: exactly 4
got in and 6 were told it had just filled up. 6 customers racing for the last
4 cakes of a day bought exactly 4.

**Unpaid orders hold their place, but not forever.** A new order holds its
slot and stock while the customer pays, for as long as the Stripe checkout
session lasts (30 minutes) plus a 5-minute margin. Expired holds simply stop
counting, so no clean-up job is needed. If the customer cancels, the hold is
released straight away.

**Trying again is safe.** The website gives each order an id. If the connection
drops and the customer sends it again, the first order is returned instead of
a second one being created.

## Other rules it enforces

- **Notice.** Bread and pastries can be ordered for the next morning.
  Celebration cakes need 48 hours, and slots sooner than that are refused.
- **Daily stock across the whole day.** A sold-out item is sold out in every
  window that day, not just the one being booked.
- **Prices fixed at order time.** Each order line stores the price paid, so
  past orders keep their totals when prices change.
- **Festive offers.** Through 31 December 2026, Mauritius time: 12% off the
  Bûche de Noël, 8% off the other celebration cakes and 10% off pastries.
  Offers never stack. The server applies them when the order is placed; the
  browser only displays them.
- **Mauritius time throughout.** Opening hours, pickup days and offer dates
  use Mauritius time (UTC+4), whatever time zone the server runs in.

## Demo safety

- **No real accounts.** "Continue as a demo guest" creates a throwaway user,
  so visitors never see each other's orders and never type real details.
- **Stripe test mode only.** The server refuses to start with a live key.
  Without any key, orders are marked paid straight away. The live demo runs
  this way.
- **No emails sent.** The confirmation email is shown on the order page.
- **Read-only manager.** The demo manager can view pickups, stock and sales,
  but can't change anything or place orders.
- **Nightly reset.** At midnight Mauritius time, Vercel Cron calls a
  protected endpoint that rebuilds the database with fresh sample data.
- **Hardening.** Rate limits on sign-in and checkout, security headers
  (Helmet), CORS limited to the front end, a 20 KB request size limit, and
  `noindex` headers on every response.

## Built with

Node.js 22 · Express 5 · PostgreSQL with plain SQL (`pg`) · Stripe ·
JSON Web Tokens · Vercel (serverless functions and Cron)

## API

| Method | Path | Who | What it does |
|---|---|---|---|
| GET | `/api/health` | anyone | Status, and whether payments are `stripe` or `simulated` |
| GET | `/api/products` | anyone | The menu, with current offer prices |
| GET | `/api/products/:slug` | anyone | One item |
| GET | `/api/promotions` | anyone | The current season's offers, if any |
| GET | `/api/slots` | anyone | Upcoming pickup windows and places left |
| GET | `/api/stock?date=YYYY-MM-DD` | anyone | Stock left per item for a pickup day |
| POST | `/api/auth/demo` | anyone | Signs in as a demo `customer` or `admin` |
| GET | `/api/me` | signed in | The current demo user |
| GET | `/api/orders` | customer | Your orders |
| POST | `/api/orders` | customer | Places an order and returns the payment page's address |
| GET | `/api/orders/:id` | customer | One of your orders, confirming payment with Stripe if needed |
| POST | `/api/orders/:id/cancel` | customer | Cancels your unpaid order and frees its slot |
| GET | `/api/admin/summary` | manager | Upcoming pickups, stock today and tomorrow, 14 days of sales |
| POST | `/api/webhooks/stripe` | Stripe | Marks orders paid or expired |
| GET | `/api/cron/reset` | Vercel Cron | Rebuilds the demo data (needs `CRON_SECRET`) |

Errors come back as `{ "error": "…" }` with a message that is safe to show
the visitor.

## Run it locally

You need Node.js 22 or later and PostgreSQL.

```sh
createdb -U postgres calis_delice
cp .env.example .env    # then fill in DATABASE_URL and JWT_SECRET
npm install
npm run db:reset        # creates the tables and the sample data
npm run dev             # http://localhost:4000
```

Then start the [front end](https://github.com/bluVshal/calis_delis_front#run-it-locally).

### Settings

| Variable | What it's for |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. |
| `JWT_SECRET` | Random string of 32+ characters that signs demo sessions. |
| `CLIENT_URL` | The front end's address, for CORS and Stripe's return links. Default `http://localhost:5180`. |
| `PORT` | Default 4000. |
| `STRIPE_SECRET_KEY` | Optional. A **test** key (`sk_test_…`). Without it, payments are simulated. |
| `STRIPE_WEBHOOK_SECRET` | Optional. Signing secret for the Stripe webhook. |
| `CRON_SECRET` | Production only. Protects the nightly reset endpoint. |

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Starts the API and restarts it when files change. |
| `npm start` | Starts the API. |
| `npm run db:reset` | Drops everything and rebuilds the sample data. |
| `npm test` | Runs the unit tests (basket checks, Mauritius dates, offers). |

## Sample data

`npm run db:reset` and the nightly job create 13 menu items, pickup slots
from three weeks ago to two weeks ahead (Tuesday to Sunday, 07:00 to 17:00),
and a few weeks of past orders so the manager view has history. The sample
orders come from a fixed random seed, so every reset produces the same data.

## Project layout

```
src/
  app.js           Routes, security middleware and error handling
  server.js        Starts the server locally
  db.js            Connection pool and transactions
  lib/orders.js    Slot and stock rules, order creation with row locking
  lib/payments.js  Stripe checkout, webhook and the simulated mode
  lib/promotions.js  Festive offers and discounted prices
  lib/auth.js      Demo sign-in and permissions
  lib/admin.js     The manager view's figures
  lib/seed.js      Menu, opening hours and sample orders
db/schema.sql      Tables and constraints
api/index.js       Entry point on Vercel
test/              Unit tests (Node's built-in test runner)
```

## Deploying

The API deploys to Vercel as one serverless function: `vercel.json` sends
every path to `api/index.js` and schedules the nightly reset. It needs a
hosted PostgreSQL database, such as Neon's free tier. Set the variables
above in Vercel's project settings, with `CLIENT_URL` pointing at the
deployed front end.
