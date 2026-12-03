import { HttpError } from './errors.js'

export const MAX_LINES = 20
export const MAX_QUANTITY = 50

/**
 * Checks the cart a visitor sends and merges repeated products.
 * Returns [{ productId, quantity }] sorted by product id, which is also the
 * order the rows get locked in, so two checkouts can never deadlock.
 */
export function parseCart(items) {
  if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'Your basket is empty.')
  if (items.length > MAX_LINES) throw new HttpError(400, `A pre-order can hold up to ${MAX_LINES} different items.`)

  const merged = new Map()
  for (const item of items) {
    const productId = Number(item?.productId)
    const quantity = Number(item?.quantity)
    if (!Number.isInteger(productId) || productId <= 0) throw new HttpError(400, 'Unknown product in your basket.')
    if (!Number.isInteger(quantity) || quantity <= 0) throw new HttpError(400, 'Quantities must be whole numbers above zero.')
    merged.set(productId, (merged.get(productId) ?? 0) + quantity)
  }
  for (const quantity of merged.values()) {
    if (quantity > MAX_QUANTITY) throw new HttpError(400, `For more than ${MAX_QUANTITY} of one item, please call the bakery.`)
  }
  return [...merged].map(([productId, quantity]) => ({ productId, quantity })).sort((a, b) => a.productId - b.productId)
}

/**
 * Checks the id the website gives each order. It is optional, so a page opened
 * before ids existed can still place an order.
 */
export function parseRequestId(value) {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string' || !/^[A-Za-z0-9-]{16,64}$/.test(value)) {
    throw new HttpError(400, 'Something went wrong. Please try again.')
  }
  return value
}

/** Whether two baskets ask for the same thing. Both are sorted by product id. */
export const sameLines = (a, b) => a.length === b.length
  && a.every((line, i) => line.productId === b[i].productId && line.quantity === b[i].quantity)

/**
 * Works out which lines don't fit the day's remaining stock.
 * `products` are rows with id, name and remaining; returns one message per problem.
 */
export function stockProblems(lines, products) {
  const byId = new Map(products.map((p) => [p.id, p]))
  const problems = []
  for (const { productId, quantity } of lines) {
    const product = byId.get(productId)
    if (!product) problems.push({ productId, message: 'This item is no longer on the menu.' })
    else if (product.remaining < quantity) {
      problems.push({
        productId,
        message: product.remaining === 0
          ? `${product.name} is sold out for that day.`
          : `Only ${product.remaining} ${product.name} left for that day.`,
      })
    }
  }
  return problems
}
