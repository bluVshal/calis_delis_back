import cors from 'cors'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import { query } from './db.js'
import { adminSummary } from './lib/admin.js'
import { demoLogin, requireUser } from './lib/auth.js'
import { HttpError } from './lib/errors.js'
import { cancelPending, createOrder, getOrder, listOrders, stockForDate, upcomingSlots } from './lib/orders.js'
import { handleWebhook, paymentMode, refreshPayment, startCheckout } from './lib/payments.js'
import { currentPromotions, priced } from './lib/promotions.js'
import { resetDatabase } from './lib/reset.js'

export const app = express()

app.set('trust proxy', 1) // behind Vercel's proxy, so rate limits see the visitor's address
app.use(helmet())
app.use(cors({ origin: process.env.CLIENT_URL ?? 'http://localhost:5180' }))
// A demo store should never turn up in search results.
app.use((_req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); next() })

// Stripe signs the exact bytes it sends, so this route needs the raw body,
// before express.json() parses it.
app.post('/api/webhooks/stripe', express.raw({ type: 'application/json' }), handleWebhook)

app.use(express.json({ limit: '20kb' }))

const limit = (max) => rateLimit({ windowMs: 15 * 60_000, limit: max, standardHeaders: 'draft-8', legacyHeaders: false })

app.get('/api/health', (_req, res) => res.json({ ok: true, payments: paymentMode }))

app.get('/api/products', async (_req, res) => {
  const { rows } = await query(
    `SELECT id, slug, name, description, category, price_cents, image_url, daily_limit, lead_time_hours
     FROM products WHERE active ORDER BY id`,
  )
  const now = new Date()
  res.json(rows.map((p) => priced(p, now)))
})

app.get('/api/products/:slug', async (req, res) => {
  const { rows: [product] } = await query(
    `SELECT id, slug, name, description, category, price_cents, image_url, daily_limit, lead_time_hours
     FROM products WHERE slug = $1 AND active`,
    [req.params.slug],
  )
  if (!product) throw new HttpError(404, 'We couldn’t find that item.')
  res.json(priced(product))
})

app.get('/api/promotions', (_req, res) => res.json(currentPromotions()))

app.get('/api/slots', async (_req, res) => res.json(await upcomingSlots()))

app.get('/api/stock', async (req, res) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(req.query.date ?? '')) throw new HttpError(400, 'Use ?date=YYYY-MM-DD.')
  res.json(await stockForDate(req.query.date))
})

app.post('/api/auth/demo', limit(30), async (req, res) => res.json(await demoLogin(req.body?.role)))

app.get('/api/me', requireUser(), (req, res) => res.json(req.user))

app.get('/api/orders', requireUser('customer'), async (req, res) => res.json(await listOrders(req.user.id)))

app.post('/api/orders', limit(40), requireUser('customer'), async (req, res) => {
  const id = await createOrder(req.user, req.body ?? {})
  res.status(201).json({ id, checkoutUrl: await startCheckout(id) })
})

app.get('/api/orders/:id', requireUser('customer'), async (req, res) => {
  let order = await getOrder(req.params.id, req.user.id)
  if (!order) throw new HttpError(404, 'We couldn’t find that order.')
  if (await refreshPayment(order)) order = await getOrder(order.id, req.user.id)
  const { stripe_session_id, user_id, ...visible } = order
  res.json(visible)
})

app.post('/api/orders/:id/cancel', requireUser('customer'), async (req, res) => {
  res.json({ cancelled: await cancelPending(Number(req.params.id), req.user.id) })
})

app.get('/api/admin/summary', requireUser('admin'), async (_req, res) => res.json(await adminSummary()))

// Called every night by Vercel Cron, which sends the CRON_SECRET as a bearer token.
app.get('/api/cron/reset', async (req, res) => {
  const secret = process.env.CRON_SECRET
  if (!secret || req.get('authorization') !== `Bearer ${secret}`) throw new HttpError(401, 'Not allowed.')
  await resetDatabase()
  res.json({ reset: true })
})

app.use((_req, _res) => { throw new HttpError(404, 'Not found.') })

app.use((error, _req, res, _next) => {
  const status = error instanceof HttpError ? error.status : error.type === 'entity.parse.failed' ? 400 : 500
  if (status === 500) console.error(error)
  res.status(status).json({
    error: status === 500 ? 'Something went wrong on our side. Please try again.' : error.message,
    ...(error.details ?? {}),
  })
})
