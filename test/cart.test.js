import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseCart, stockProblems } from '../src/lib/cart.js'

test('merges repeated products and sorts by id', () => {
  const lines = parseCart([
    { productId: 5, quantity: 2 },
    { productId: 2, quantity: 1 },
    { productId: 5, quantity: 3 },
  ])
  assert.deepEqual(lines, [{ productId: 2, quantity: 1 }, { productId: 5, quantity: 5 }])
})

test('rejects empty baskets, bad quantities and huge orders', () => {
  assert.throws(() => parseCart([]), /empty/)
  assert.throws(() => parseCart([{ productId: 1, quantity: 0 }]), /whole numbers/)
  assert.throws(() => parseCart([{ productId: 1, quantity: 1.5 }]), /whole numbers/)
  assert.throws(() => parseCart([{ productId: 'abc', quantity: 1 }]), /Unknown product/)
  assert.throws(() => parseCart([{ productId: 1, quantity: 30 }, { productId: 1, quantity: 30 }]), /call the bakery/)
})

test('reports items that do not fit the day’s stock', () => {
  const stock = [
    { id: 1, name: 'Baguette', remaining: 10 },
    { id: 2, name: 'Coconut cake', remaining: 1 },
    { id: 3, name: 'Napolitaine', remaining: 0 },
  ]
  const problems = stockProblems(
    [{ productId: 1, quantity: 10 }, { productId: 2, quantity: 2 }, { productId: 3, quantity: 1 }, { productId: 9, quantity: 1 }],
    stock,
  )
  assert.deepEqual(problems.map((p) => p.productId), [2, 3, 9])
  assert.match(problems[0].message, /Only 1 Coconut cake left/)
  assert.match(problems[1].message, /sold out/)
})
