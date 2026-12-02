import { query } from '../db.js'
import { COUNTS, stockForDate } from './orders.js'
import { addDays, localDate } from './time.js'

/** Everything the read-only manager page shows. */
export async function adminSummary(now = new Date()) {
  const today = localDate(now)
  const tomorrow = addDays(today, 1)

  const { rows: upcoming } = await query(
    `SELECT o.id, o.status, o.customer_name, o.total_cents, o.note, s.starts_at AS pickup_starts_at,
            (SELECT json_agg(json_build_object('name', p.name, 'quantity', oi.quantity) ORDER BY p.name)
             FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = o.id) AS items
     FROM orders o JOIN pickup_slots s ON s.id = o.slot_id
     WHERE o.pickup_date BETWEEN $1 AND $2 AND ${COUNTS}
     ORDER BY s.starts_at, o.id`,
    [today, addDays(today, 2)],
  )

  // Paid sales per pickup day for the last two weeks, including days with no sales.
  const { rows: sales } = await query(
    `SELECT d::date AS date,
            COALESCE(sum(o.total_cents), 0)::int AS total_cents,
            count(o.id)::int AS orders
     FROM generate_series($1::date, $2::date, interval '1 day') d
     LEFT JOIN orders o ON o.pickup_date = d::date AND o.status IN ('paid', 'ready', 'collected')
     GROUP BY d ORDER BY d`,
    [addDays(today, -13), today],
  )

  const [stockToday, stockTomorrow] = await Promise.all([stockForDate(today), stockForDate(tomorrow)])
  const stock = stockToday.map((p, i) => ({
    id: p.id,
    name: p.name,
    daily_limit: p.daily_limit,
    today: p.remaining,
    tomorrow: stockTomorrow[i].remaining,
  }))

  return { today, upcoming, sales, stock }
}
