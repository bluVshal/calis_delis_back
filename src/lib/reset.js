import { readFile } from 'node:fs/promises'
import { transaction } from '../db.js'
import { seed } from './seed.js'

const SCHEMA = new URL('../../db/schema.sql', import.meta.url)

/** Drops everything and rebuilds the demo data. Used by `npm run db:reset` and the nightly job. */
export async function resetDatabase(now = new Date()) {
  const schema = await readFile(SCHEMA, 'utf8')
  await transaction(async (client) => {
    await client.query(schema)
    await seed(client, now)
  })
}
