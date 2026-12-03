import Stripe from 'stripe'
import { query } from '../db.js'
import { HttpError } from './errors.js'
import { HOLD_MINUTES, cancelPending, getOrder, markPaid } from './orders.js'

const key = process.env.STRIPE_SECRET_KEY
// This is a demo store: refuse to start with a live key, so it can never take real money.
if (key && !key.startsWith('sk_test_')) {
  throw new Error('STRIPE_SECRET_KEY must be a test key (sk_test_...). This demo store never takes real payments.')
}
const stripe = key ? new Stripe(key) : null

/** 'stripe' when a test key is set, otherwise 'simulated' (orders are marked paid straight away). */
export const paymentMode = stripe ? 'stripe' : 'simulated'

/**
 * Starts payment for a pending order. Returns the URL to send the visitor to.
 * Safe to repeat: an order that is already being paid gives back the same payment page.
 */
export async function startCheckout(orderId) {
  const order = await getOrder(orderId)
  const clientUrl = process.env.CLIENT_URL ?? 'http://localhost:5180'

  const orderUrl = `${clientUrl}/orders/${order.id}?paid=1`

  if (order.status !== 'pending') return orderUrl
  if (!stripe) {
    await markPaid(order.id)
    return orderUrl
  }

  if (order.stripe_session_id) {
    const session = await stripe.checkout.sessions.retrieve(order.stripe_session_id)
    if (session.status === 'open') return session.url
    if (session.payment_status === 'paid') {
      await markPaid(order.id)
      return orderUrl
    }
    await cancelPending(order.id)
    throw new HttpError(502, 'Payment could not be started. Please try again.')
  }

  try {
    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      line_items: order.items.map((item) => ({
        quantity: item.quantity,
        price_data: {
          currency: 'mur',
          unit_amount: item.unit_price_cents,
          product_data: { name: item.name },
        },
      })),
      metadata: { order_id: String(order.id) },
      success_url: orderUrl,
      cancel_url: `${clientUrl}/checkout?cancelled=${order.id}`,
      expires_at: Math.floor(order.created_at.getTime() / 1000) + HOLD_MINUTES * 60 + 60,
      custom_text: { submit: { message: 'Demo store: use the test card 4242 4242 4242 4242. No real payment is taken.' } },
    }, {
      // Two copies of the same request get the same payment page.
      idempotencyKey: `order-${order.id}-${order.created_at.getTime()}`,
    })
    // Hold a little past the session's expiry, so a payment made in the last
    // second can't find its slot already given to someone else.
    await query(
      `UPDATE orders SET stripe_session_id = $1, hold_until = to_timestamp($2) + interval '5 minutes' WHERE id = $3`,
      [session.id, session.expires_at, order.id],
    )
    return session.url
  } catch (error) {
    // Free the slot and stock rather than holding them for a payment that can't happen.
    await cancelPending(order.id)
    console.error('Stripe checkout failed', error)
    throw new HttpError(502, 'Payment could not be started. Please try again.')
  }
}

/**
 * Asks Stripe whether a pending order has been paid. The webhook normally does
 * this, but checking when the visitor lands on their order page means it also
 * works locally, where Stripe can't reach the webhook.
 */
export async function refreshPayment(order) {
  if (!stripe || order.status !== 'pending' || !order.stripe_session_id) return false
  const session = await stripe.checkout.sessions.retrieve(order.stripe_session_id)
  if (session.payment_status === 'paid') {
    await markPaid(order.id)
    return true
  }
  return false
}

/** Express handler for Stripe's webhook. Needs the raw request body to check the signature. */
export async function handleWebhook(req, res) {
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) return res.status(404).end()
  let event
  try {
    event = stripe.webhooks.constructEvent(req.body, req.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET)
  } catch {
    return res.status(400).send('Invalid signature')
  }
  const orderId = Number(event.data.object?.metadata?.order_id)
  if (orderId) {
    if (event.type === 'checkout.session.completed' && event.data.object.payment_status === 'paid') await markPaid(orderId)
    if (event.type === 'checkout.session.expired') await cancelPending(orderId)
  }
  res.json({ received: true })
}
