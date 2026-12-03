-- Calis Delice International: database schema.
-- Everything here is demo data. scripts/reset-db.js drops and rebuilds it,
-- and the nightly reset job does the same in production.

DROP TABLE IF EXISTS order_items, orders, pickup_slots, products, users CASCADE;

-- Nobody signs up. Each "demo login" creates a throwaway user, so visitors
-- never see each other's orders. The nightly reset removes them all.
CREATE TABLE users (
  id           serial PRIMARY KEY,
  role         text NOT NULL CHECK (role IN ('customer', 'admin')),
  display_name text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE products (
  id              serial PRIMARY KEY,
  slug            text NOT NULL UNIQUE,
  name            text NOT NULL,
  description     text NOT NULL,
  category        text NOT NULL,
  price_cents     integer NOT NULL CHECK (price_cents > 0),
  image_url       text NOT NULL,
  -- How many the bakery can make for any one pickup day.
  daily_limit     integer NOT NULL CHECK (daily_limit > 0),
  -- How much notice the kitchen needs: bread overnight, celebration cakes two days.
  lead_time_hours integer NOT NULL DEFAULT 12 CHECK (lead_time_hours >= 0),
  active          boolean NOT NULL DEFAULT true
);

-- A pickup window at the counter. Capacity is how many orders the counter can
-- hand over in that window.
CREATE TABLE pickup_slots (
  id        serial PRIMARY KEY,
  starts_at timestamptz NOT NULL UNIQUE,
  ends_at   timestamptz NOT NULL,
  capacity  integer NOT NULL CHECK (capacity > 0)
);

CREATE TABLE orders (
  id                serial PRIMARY KEY,
  user_id           integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot_id           integer NOT NULL REFERENCES pickup_slots(id),
  -- The day this order is collected, copied from the slot (in Mauritius time)
  -- so daily stock can be counted without a join.
  pickup_date       date NOT NULL,
  status            text NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'paid', 'ready', 'collected', 'cancelled')),
  customer_name     text NOT NULL,
  note              text,
  total_cents       integer NOT NULL,
  -- Chosen by the website for each order, so sending it again can't save it twice.
  request_id        text,
  stripe_session_id text UNIQUE,
  -- A pending order holds its slot and stock until this time. After that it
  -- stops counting, even if Stripe hasn't told us the session expired yet.
  hold_until        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  paid_at           timestamptz
);

CREATE INDEX orders_user_idx ON orders (user_id, created_at DESC);
-- A cancelled order frees its request id, so the customer can try again.
CREATE UNIQUE INDEX orders_request_idx ON orders (user_id, request_id) WHERE status <> 'cancelled';
CREATE INDEX orders_slot_idx ON orders (slot_id);
CREATE INDEX orders_pickup_date_idx ON orders (pickup_date);

CREATE TABLE order_items (
  order_id         integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id       integer NOT NULL REFERENCES products(id),
  quantity         integer NOT NULL CHECK (quantity > 0),
  -- The price when the order was placed, so old orders keep their totals
  -- if prices change later.
  unit_price_cents integer NOT NULL,
  PRIMARY KEY (order_id, product_id)
);
