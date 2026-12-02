import { localTime } from './time.js'

// Christmas 2026. Offers run until the end of 31 December in Mauritius, and
// apply to orders placed before then, whatever their pickup day.
export const FESTIVE_SEASON = {
  id: 'christmas-2026',
  startsAt: localTime('2026-12-01', 0),
  endsAt: localTime('2027-01-01', 0),
}

export const BUCHE_SLUG = 'buche-de-noel'

// The first offer that matches a product applies; offers never stack.
export const OFFERS = [
  { id: 'buche', percent: 12, applies: (p) => p.slug === BUCHE_SLUG },
  // All the other celebration cakes, which customers order for birthdays.
  { id: 'birthday-cakes', percent: 8, applies: (p) => p.category === 'Cakes' },
  { id: 'pastries', percent: 10, applies: (p) => p.category === 'Pastries' },
]

export const isFestive = (now = new Date()) => now >= FESTIVE_SEASON.startsAt && now < FESTIVE_SEASON.endsAt

/** The offer for a product at a moment, or null. Needs the product's slug and category. */
export function offerFor(product, now = new Date()) {
  if (!isFestive(now)) return null
  return OFFERS.find((o) => o.applies(product)) ?? null
}

/** A price after a percentage off, rounded to the nearest rupee. */
export const discounted = (cents, percent) => Math.round((cents * (100 - percent)) / 100 / 100) * 100

/**
 * The price a product sells at right now. `price_cents` becomes the price to
 * pay; when an offer applies, the usual price and the offer come along too.
 */
export function priced(product, now = new Date()) {
  const offer = offerFor(product, now)
  if (!offer) return product
  return {
    ...product,
    price_cents: discounted(product.price_cents, offer.percent),
    regular_price_cents: product.price_cents,
    offer: { id: offer.id, percent: offer.percent, ends_at: FESTIVE_SEASON.endsAt },
  }
}

/** What the site shows about the current season: nothing outside it. */
export function currentPromotions(now = new Date()) {
  if (!isFestive(now)) return { season: null, offers: [] }
  return {
    season: { id: FESTIVE_SEASON.id, ends_at: FESTIVE_SEASON.endsAt },
    offers: OFFERS.map(({ id, percent }) => ({ id, percent })),
  }
}
