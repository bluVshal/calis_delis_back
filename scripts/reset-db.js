import { pool } from '../src/db.js'
import { resetDatabase } from '../src/lib/reset.js'

try {
  await resetDatabase()
  const { rows } = await pool.query(`
    SELECT (SELECT count(*) FROM products) AS products,
           (SELECT count(*) FROM pickup_slots) AS slots,
           (SELECT count(*) FROM orders) AS orders`)
  console.log(`Database reset: ${rows[0].products} products, ${rows[0].slots} pickup slots, ${rows[0].orders} sample orders.`)
} finally {
  await pool.end()
}
