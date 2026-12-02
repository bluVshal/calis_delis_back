import pg from 'pg'

// Return Postgres `date` columns as plain 'YYYY-MM-DD' strings instead of
// JavaScript dates at local midnight, which shift with the server's time zone.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value)

if (!process.env.DATABASE_URL) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.')
}

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 })

export const query = (text, params) => pool.query(text, params)

/** Runs `work(client)` inside a transaction, rolling back if it throws. */
export async function transaction(work) {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}
