import assert from 'node:assert/strict'
import { test } from 'node:test'
import { currentPromotions, discounted, isFestive, priced } from '../src/lib/promotions.js'

const during = new Date('2026-12-15T08:00:00Z')
const buche = { slug: 'buche-de-noel', category: 'Cakes', price_cents: 95000 }
const cake = { slug: 'gateau-chocolat', category: 'Cakes', price_cents: 85000 }
const pastry = { slug: 'napolitaine', category: 'Pastries', price_cents: 3000 }
const bread = { slug: 'baguette', category: 'Bread', price_cents: 2500 }

test('the season ends at midnight on 31 December, Mauritius time', () => {
  assert.equal(isFestive(during), true)
  // 23:59 on 31 Dec in Mauritius is 19:59 UTC.
  assert.equal(isFestive(new Date('2026-12-31T19:59:00Z')), true)
  assert.equal(isFestive(new Date('2026-12-31T20:00:00Z')), false)
  assert.equal(isFestive(new Date('2026-11-30T12:00:00Z')), false)
})

test('12% off the bûche, 8% off other cakes, 10% off pastries, nothing off bread', () => {
  assert.equal(priced(buche, during).price_cents, 83600)
  assert.equal(priced(buche, during).offer.percent, 12)
  assert.equal(priced(cake, during).price_cents, 78200)
  assert.equal(priced(cake, during).regular_price_cents, 85000)
  assert.equal(priced(pastry, during).price_cents, 2700)
  assert.equal(priced(bread, during), bread)
})

test('prices go back to normal after the season', () => {
  const after = new Date('2027-01-02T08:00:00Z')
  assert.equal(priced(cake, after).price_cents, 85000)
  assert.deepEqual(currentPromotions(after), { season: null, offers: [] })
})

test('discounts round to the nearest rupee', () => {
  assert.equal(discounted(4550, 10), 4100) // Rs 40.95 → Rs 41
})
