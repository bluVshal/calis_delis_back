import { query, transaction } from '../db.js'
import { parseCart, parseRequestId, sameLines, stockProblems } from './cart.js'
import { HttpError } from './errors.js'
import { priced } from './promotions.js'
import { localDate } from './time.js'

// How long an unpaid order holds its slot and stock. Stripe's shortest checkout
// session is 30 minutes, so the two expire together.
export const HOLD_MINUTES = 30

// An order takes up a slot and stock once it is paid, or while it is pending and
// still inside its hold. Expired holds free up on their own: nothing has to clean them.
export const COUNTS = `(o.status IN ('paid', 'ready', 'collected') OR (o.status = 'pending' AND o.hold_until > now()))`

/** Remaining stock of every active product for one pickup date. */
export async function stockForDate(date, client = { query }) {
  const { rows } = await client.query(
    `SELECT p.id, p.name, p.daily_limit,
            p.daily_limit - COALESCE((
              SELECT sum(oi.quantity) FROM order_items oi JOIN orders o ON o.id = oi.order_id
              WHERE oi.product_id = p.id AND o.pickup_date = $1 AND ${COUNTS}
            ), 0)::int AS remaining
     FROM products p WHERE p.active ORDER BY p.id`,
    [date],
  )
  return rows.map((r) => ({ ...r, remaining: Math.max(0, r.remaining) }))
}

/** Upcoming pickup slots with how many orders each can still take. */
export async function upcomingSlots() {
  const { rows } = await query(
    `SELECT s.id, s.starts_at, s.ends_at, s.capacity,
            s.capacity - (SELECT count(*) FROM orders o WHERE o.slot_id = s.id AND ${COUNTS})::int AS remaining
     FROM pickup_slots s WHERE s.starts_at > now() ORDER BY s.starts_at`,
  )
  return rows.map((s) => ({ ...s, date: localDate(s.starts_at), remaining: Math.max(0, s.remaining) }))
}

/**
 * The order already saved for this request id, or null. Refuses if that order
 * is different: the customer changed something after the first try was saved.
 */
async function savedOrder(client, userId, requestId, { lines, slotId, note }) {
  const { rows: [order] } = await client.query(
    `SELECT id, slot_id, note FROM orders WHERE user_id = $1 AND request_id = $2 AND status <> 'cancelled'`,
    [userId, requestId],
  )
  if (!order) return null
  const { rows: saved } = await client.query(
    'SELECT product_id AS "productId", quantity FROM order_items WHERE order_id = $1 ORDER BY product_id', [order.id],
  )
  if (order.slot_id !== slotId || order.note !== note || !sameLines(saved, lines)) {
    throw new HttpError(409, 'Your first order was already saved. Please check it before placing another.', { savedOrderId: order.id })
  }
  return order.id
}

/**
 * Creates a pending order, holding the slot and stock for HOLD_MINUTES.
 *
 * Two people can try to take the last slot or the last cake at the same moment.
 * Locking the slot row, then each product row in id order, makes those
 * checkouts wait for each other, so the second one sees the first one's order
 * and is refused instead of overbooking.
 *
 * Safe to retry: the same `requestId` returns the order it already created.
 */
export async function createOrder(user, { items, slotId, note, requestId: rawRequestId }) {
  const requestId = parseRequestId(rawRequestId)
  const lines = parseCart(items)
  const cleanNote = typeof note === 'string' ? note.trim().slice(0, 300) || null : null

  return transaction(async (client) => {
    if (requestId) {
      // The same order may arrive twice at once. The second copy waits here,
      // then finds the first one saved.
      await client.query('SELECT id FROM users WHERE id = $1 FOR UPDATE', [user.id])
      const saved = await savedOrder(client, user.id, requestId, { lines, slotId: Number(slotId), note: cleanNote })
      if (saved) return saved
    }

    const { rows: [slot] } = await client.query(
      'SELECT id, starts_at, capacity FROM pickup_slots WHERE id = $1 FOR UPDATE', [Number(slotId)],
    )
    if (!slot) throw new HttpError(400, 'Please choose a pickup time.')

    const ids = lines.map((l) => l.productId)
    const { rows: products } = await client.query(
      `SELECT id, slug, category, name, price_cents, lead_time_hours FROM products
       WHERE id = ANY($1) AND active ORDER BY id FOR UPDATE`, [ids],
    )
    if (products.length !== ids.length) throw new HttpError(400, 'Something in your basket is no longer on the menu.')

    const leadHours = Math.max(...products.map((p) => p.lead_time_hours))
    if (slot.starts_at.getTime() < Date.now() + leadHours * 3600_000) {
      throw new HttpError(409, leadHours >= 24
        ? `Your basket has an item that needs ${leadHours / 24} days' notice. Please choose a later pickup.`
        : 'That pickup time is too soon for the kitchen. Please choose a later one.')
    }

    const { rows: [{ taken }] } = await client.query(
      `SELECT count(*)::int AS taken FROM orders o WHERE o.slot_id = $1 AND ${COUNTS}`, [slot.id],
    )
    if (taken >= slot.capacity) throw new HttpError(409, 'That pickup time has just filled up. Please choose another.')

    const pickupDate = localDate(slot.starts_at)
    const stock = await stockForDate(pickupDate, client)
    const problems = stockProblems(lines, stock)
    if (problems.length) throw new HttpError(409, problems.map((p) => p.message).join(' '), { problems })

    // Festive offers apply at the moment the order is placed.
    const now = new Date()
    const priceOf = new Map(products.map((p) => [p.id, priced(p, now).price_cents]))
    const total = lines.reduce((sum, l) => sum + priceOf.get(l.productId) * l.quantity, 0)

    const { rows: [order] } = await client.query(
      `INSERT INTO orders (user_id, slot_id, pickup_date, customer_name, note, total_cents, request_id, hold_until)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(mins => $8)) RETURNING id`,
      [user.id, slot.id, pickupDate, user.display_name, cleanNote, total, requestId, HOLD_MINUTES],
    )
    for (const l of lines) {
      await client.query(
        'INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents) VALUES ($1, $2, $3, $4)',
        [order.id, l.productId, l.quantity, priceOf.get(l.productId)],
      )
    }
    return order.id
  })
}

/** One order with its lines and slot, or null. Pass `userId` to only find that customer's own order. */
export async function getOrder(id, userId) {
  const { rows: [order] } = await query(
    `SELECT o.id, o.user_id, o.status, o.customer_name, o.note, o.total_cents, o.pickup_date,
            o.stripe_session_id, o.hold_until, o.created_at, o.paid_at,
            s.starts_at AS pickup_starts_at, s.ends_at AS pickup_ends_at
     FROM orders o JOIN pickup_slots s ON s.id = o.slot_id
     WHERE o.id = $1 AND ($2::int IS NULL OR o.user_id = $2)`,
    [Number(id), userId ?? null],
  )
  if (!order) return null
  const { rows: items } = await query(
    `SELECT p.id AS product_id, p.name, p.slug, p.image_url, oi.quantity, oi.unit_price_cents
     FROM order_items oi JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = $1 ORDER BY p.name`,
    [order.id],
  )
  return { ...order, items }
}

export async function listOrders(userId) {
  const { rows } = await query(
    `SELECT o.id, o.status, o.total_cents, o.pickup_date, o.hold_until, o.created_at, s.starts_at AS pickup_starts_at,
            (SELECT sum(quantity)::int FROM order_items WHERE order_id = o.id) AS item_count
     FROM orders o JOIN pickup_slots s ON s.id = o.slot_id
     WHERE o.user_id = $1 ORDER BY o.created_at DESC`,
    [userId],
  )
  return rows
}

export async function markPaid(orderId) {
  await query(
    "UPDATE orders SET status = 'paid', paid_at = now(), hold_until = NULL WHERE id = $1 AND status = 'pending'",
    [orderId],
  )
}

export async function cancelPending(orderId, userId) {
  const { rowCount } = await query(
    `UPDATE orders SET status = 'cancelled', hold_until = NULL
     WHERE id = $1 AND status = 'pending' AND ($2::int IS NULL OR user_id = $2)`,
    [orderId, userId ?? null],
  )
  return rowCount > 0
}
