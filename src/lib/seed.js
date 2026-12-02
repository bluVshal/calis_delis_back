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

/**
 * Inserts many rows with one statement: each column is sent as an array and
 * unnest() turns the arrays back into rows. One round trip per table instead
 * of one per row, which matters when the database is a continent away.
 * `columns` maps each column name to [postgres type, values].
 */
async function insertMany(client, table, columns) {
  const names = Object.keys(columns)
  if (columns[names[0]][1].length === 0) return
  const arrays = names.map((n, i) => `$${i + 1}::${columns[n][0]}[]`)
  await client.query(
    `INSERT INTO ${table} (${names.join(', ')}) SELECT * FROM unnest(${arrays.join(', ')})`,
    names.map((n) => columns[n][1]),
  )
  // Ids were chosen here, so move the table's id counter past them.
  if (names.includes('id')) {
    await client.query(`SELECT setval(pg_get_serial_sequence('${table}', 'id'), (SELECT max(id) FROM ${table}))`)
  }
}

const column = (rows, key) => rows.map((r) => r[key])

/** Fills an empty database with products, pickup slots and sample orders. */
export async function seed(client, now = new Date()) {
  const today = localDate(now)

  // The tables are brand new, so ids can be numbered here, starting at 1.
  // The nightly reset takes seasonal items off the menu once the season ends.
  const allProducts = PRODUCTS.map((p, i) => ({
    ...p, id: i + 1, price_cents: p.price, daily_limit: p.limit, active: !p.seasonal || isFestive(now),
  }))
  await insertMany(client, 'products', {
    id: ['int', column(allProducts, 'id')],
    slug: ['text', column(allProducts, 'slug')],
    name: ['text', column(allProducts, 'name')],
    description: ['text', column(allProducts, 'description')],
    category: ['text', column(allProducts, 'category')],
    price_cents: ['int', column(allProducts, 'price')],
    image_url: ['text', allProducts.map((p) => `/products/${p.slug}.svg`)],
    daily_limit: ['int', column(allProducts, 'limit')],
    lead_time_hours: ['int', column(allProducts, 'lead')],
    active: ['boolean', column(allProducts, 'active')],
  })
  const products = allProducts.filter((p) => p.active)

  const slots = slotTimes(today).map((s, i) => ({ ...s, id: i + 1 }))
  await insertMany(client, 'pickup_slots', {
    id: ['int', column(slots, 'id')],
    starts_at: ['timestamptz', column(slots, 'startsAt')],
    ends_at: ['timestamptz', column(slots, 'endsAt')],
    capacity: ['int', slots.map(() => OPENING.capacity)],
  })

  // Sample customers and orders, so the admin page has history to show.
  const users = SAMPLE_NAMES.map((name, i) => ({ id: i + 1, name, role: 'customer' }))
  const people = [...users, { id: users.length + 1, name: 'Demo manager', role: 'admin' }]
  await insertMany(client, 'users', {
    id: ['int', column(people, 'id')],
    role: ['text', column(people, 'role')],
    display_name: ['text', column(people, 'name')],
  })

  const rand = random(42)
  const pick = (list) => list[Math.floor(rand() * list.length)]
  // Units already promised per product per day, so samples never break a daily limit.
  const sold = new Map()
  const soldKey = (date, product) => `${date}:${product.id}`
  const orders = []
  const items = []

  for (const slot of slots) {
    // Past slots are busy; the next couple of days have a few orders already.
    const past = slot.startsAt < now
    if (!past && slot.date > addDays(today, 2)) continue
    const count = Math.floor(rand() * (past ? 3 : 2))
    for (let n = 0; n < count; n++) {
      const user = pick(users)
      const lines = new Map()
      const lineCount = 1 + Math.floor(rand() * 3)
      for (let i = 0; i < lineCount; i++) {
        const product = pick(products)
        const qty = product.daily_limit <= 6 ? 1 : 1 + Math.floor(rand() * 3)
        const key = soldKey(slot.date, product)
        if ((sold.get(key) ?? 0) + qty > product.daily_limit) continue
        if (product.daily_limit <= 6 && rand() > 0.2) continue // cakes are occasional
        sold.set(key, (sold.get(key) ?? 0) + qty)
        lines.set(product, (lines.get(product) ?? 0) + qty)
      }
      if (lines.size === 0) continue
      const createdAt = new Date(slot.startsAt.getTime() - (20 + rand() * 30) * 3600_000)
      // Sample orders pay what the order would have cost when it was placed.
      const priceOf = (p) => priced(p, createdAt).price_cents
      const order = {
        id: orders.length + 1,
        user_id: user.id,
        slot_id: slot.id,
        pickup_date: slot.date,
        status: past ? 'collected' : slot.date === today ? 'ready' : 'paid',
        customer_name: user.name,
        total_cents: [...lines].reduce((sum, [p, qty]) => sum + priceOf(p) * qty, 0),
        created_at: createdAt,
      }
      orders.push(order)
      for (const [p, qty] of lines) items.push({ order_id: order.id, product_id: p.id, quantity: qty, unit_price_cents: priceOf(p) })
    }
  }

  await insertMany(client, 'orders', {
    id: ['int', column(orders, 'id')],
    user_id: ['int', column(orders, 'user_id')],
    slot_id: ['int', column(orders, 'slot_id')],
    pickup_date: ['date', column(orders, 'pickup_date')],
    status: ['text', column(orders, 'status')],
    customer_name: ['text', column(orders, 'customer_name')],
    total_cents: ['int', column(orders, 'total_cents')],
    created_at: ['timestamptz', column(orders, 'created_at')],
    paid_at: ['timestamptz', column(orders, 'created_at')],
  })
  await insertMany(client, 'order_items', {
    order_id: ['int', column(items, 'order_id')],
    product_id: ['int', column(items, 'product_id')],
    quantity: ['int', column(items, 'quantity')],
    unit_price_cents: ['int', column(items, 'unit_price_cents')],
  })
}
