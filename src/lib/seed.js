import { BUCHE_SLUG, isFestive, priced } from './promotions.js'
import { addDays, localDate, localTime, weekday } from './time.js'

// Prices are in Mauritian rupee cents: 2500 is Rs 25.
export const PRODUCTS = [
  { slug: 'baguette', name: 'Baguette', category: 'Bread', price: 2500, limit: 60, lead: 12,
    description: 'Long, crackly crust and an open crumb. Baked at dawn.' },
  { slug: 'pain-maison', name: 'Pain maison', category: 'Bread', price: 1500, limit: 80, lead: 12,
    description: 'The everyday round loaf, soft inside, for butter and a cup of tea.' },
  { slug: 'pain-complet', name: 'Wholemeal loaf', category: 'Bread', price: 6500, limit: 20, lead: 12,
    description: 'Wholemeal flour and a slow overnight rise. Keeps well for three days.' },
  { slug: 'croissant', name: 'Butter croissant', category: 'Viennoiserie', price: 4500, limit: 48, lead: 12,
    description: 'Laminated by hand with French butter. Flaky outside, tender inside.' },
  { slug: 'pain-au-chocolat', name: 'Pain au chocolat', category: 'Viennoiserie', price: 5000, limit: 48, lead: 12,
    description: 'Croissant dough folded around two bars of dark chocolate.' },
  { slug: 'macatia-coco', name: 'Macatia coco', category: 'Viennoiserie', price: 2500, limit: 40, lead: 12,
    description: 'Soft sweet bun with a grated coconut filling, a Mauritian favourite.' },
  { slug: 'napolitaine', name: 'Napolitaine', category: 'Pastries', price: 3000, limit: 36, lead: 12,
    description: 'Two shortbread rounds with jam between, under a pink fondant glaze.' },
  { slug: 'gateau-patate', name: 'Gâteau patate', category: 'Pastries', price: 2000, limit: 40, lead: 12,
    description: 'Sweet potato pastry filled with coconut and cardamom, fried golden.' },
  { slug: 'tarte-banane', name: 'Banana tart', category: 'Pastries', price: 4000, limit: 24, lead: 12,
    description: 'Caramelised banana on vanilla custard in a crisp tart shell.' },
  { slug: 'gateau-coco', name: 'Coconut cake', category: 'Cakes', price: 45000, limit: 6, lead: 48,
    description: 'Whole coconut sponge for 8 people. Needs two days’ notice.' },
  { slug: 'gateau-chocolat', name: 'Chocolate celebration cake', category: 'Cakes', price: 85000, limit: 4, lead: 48,
    description: 'Three layers of dark chocolate sponge and ganache, for 12 people. Needs two days’ notice.' },
  { slug: 'foret-noire', name: 'Black forest gâteau', category: 'Cakes', price: 80000, limit: 4, lead: 48,
    description: 'Chocolate sponge, cherries and whipped cream, for 10 people. Needs two days’ notice.' },
  // Only on the menu during the festive season (see promotions.js).
  { slug: BUCHE_SLUG, name: 'Bûche de Noël', category: 'Cakes', price: 95000, limit: 6, lead: 48, seasonal: true,
    description: 'Chocolate sponge rolled around chestnut cream, finished like a yule log. For 8 people. Needs two days’ notice.' },
]

// Open Tuesday to Sunday, 07:00 to 17:00, with half-hour pickup windows.
export const OPENING = { closedWeekday: 1, firstHour: 7, lastHour: 17, slotMinutes: 30, capacity: 4 }
export const DAYS_BACK = 21
export const DAYS_AHEAD = 14

export function slotTimes(today) {
  const slots = []
  for (let offset = -DAYS_BACK; offset <= DAYS_AHEAD; offset++) {
    const date = addDays(today, offset)
    if (weekday(date) === OPENING.closedWeekday) continue
    for (let minutes = OPENING.firstHour * 60; minutes < OPENING.lastHour * 60; minutes += OPENING.slotMinutes) {
      const startsAt = localTime(date, Math.floor(minutes / 60), minutes % 60)
      slots.push({ date, startsAt, endsAt: new Date(startsAt.getTime() + OPENING.slotMinutes * 60_000) })
    }
  }
  return slots
}

// A small, repeatable random sequence, so every reset produces the same sample data.
function random(seed) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 2 ** 32
    return s / 2 ** 32
  }
}

const SAMPLE_NAMES = ['Anjali R.', 'Kevin L.', 'Marie-Claire D.', 'Yusuf B.', 'Priya S.', 'Jean-Marc T.', 'Aisha M.', 'Li Wei C.']

/** Fills an empty database with products, pickup slots and sample orders. */
export async function seed(client, now = new Date()) {
  const today = localDate(now)

  const products = []
  for (const p of PRODUCTS) {
    const { rows } = await client.query(
      `INSERT INTO products (slug, name, description, category, price_cents, image_url, daily_limit, lead_time_hours, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id, slug, category, price_cents, daily_limit, active`,
      [p.slug, p.name, p.description, p.category, p.price, `/products/${p.slug}.svg`, p.limit, p.lead, !p.seasonal || isFestive(now)],
    )
    // The nightly reset takes seasonal items off the menu once the season ends.
    if (rows[0].active) products.push(rows[0])
  }

  const slots = []
  for (const s of slotTimes(today)) {
    const { rows } = await client.query(
      'INSERT INTO pickup_slots (starts_at, ends_at, capacity) VALUES ($1, $2, $3) RETURNING id',
      [s.startsAt, s.endsAt, OPENING.capacity],
    )
    slots.push({ ...s, id: rows[0].id })
  }

  // Sample customers and orders, so the admin page has history to show.
  const users = []
  for (const name of SAMPLE_NAMES) {
    const { rows } = await client.query(
      "INSERT INTO users (role, display_name) VALUES ('customer', $1) RETURNING id", [name],
    )
    users.push({ id: rows[0].id, name })
  }
  await client.query("INSERT INTO users (role, display_name) VALUES ('admin', 'Demo manager')")

  const rand = random(42)
  const pick = (list) => list[Math.floor(rand() * list.length)]
  // Units already promised per product per day, so samples never break a daily limit.
  const sold = new Map()
  const soldKey = (date, product) => `${date}:${product.id}`

  for (const slot of slots) {
    // Past slots are busy; the next couple of days have a few orders already.
    const past = slot.startsAt < now
    if (!past && slot.date > addDays(today, 2)) continue
    const orders = Math.floor(rand() * (past ? 3 : 2))
    for (let n = 0; n < orders; n++) {
      const user = pick(users)
      const lines = new Map()
      const count = 1 + Math.floor(rand() * 3)
      for (let i = 0; i < count; i++) {
        const product = pick(products)
        const qty = product.daily_limit <= 6 ? 1 : 1 + Math.floor(rand() * 3)
        const key = soldKey(slot.date, product)
        if ((sold.get(key) ?? 0) + qty > product.daily_limit) continue
        if (product.daily_limit <= 6 && rand() > 0.2) continue // cakes are occasional
        sold.set(key, (sold.get(key) ?? 0) + qty)
        lines.set(product, (lines.get(product) ?? 0) + qty)
      }
      if (lines.size === 0) continue
      const status = past ? 'collected' : slot.date === today ? 'ready' : 'paid'
      const createdAt = new Date(slot.startsAt.getTime() - (20 + rand() * 30) * 3600_000)
      // Sample orders pay what the order would have cost when it was placed.
      const priceOf = (p) => priced(p, createdAt).price_cents
      const total = [...lines].reduce((sum, [p, qty]) => sum + priceOf(p) * qty, 0)
      const { rows } = await client.query(
        `INSERT INTO orders (user_id, slot_id, pickup_date, status, customer_name, total_cents, created_at, paid_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $7) RETURNING id`,
        [user.id, slot.id, slot.date, status, user.name, total, createdAt],
      )
      for (const [p, qty] of lines) {
        await client.query(
          'INSERT INTO order_items (order_id, product_id, quantity, unit_price_cents) VALUES ($1, $2, $3, $4)',
          [rows[0].id, p.id, qty, priceOf(p)],
        )
      }
    }
  }
}
