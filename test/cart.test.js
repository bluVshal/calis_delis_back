import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseCart, parseRequestId, sameLines, stockProblems } from '../src/lib/cart.js'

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

test('an order id is optional, but must look like one', () => {
  assert.equal(parseRequestId(undefined), null)
  assert.equal(parseRequestId('0123456789abcdef'), '0123456789abcdef')
  for (const bad of ['short', 'x'.repeat(65), 'has spaces in the id', 1234567890123456, {}]) {
    assert.throws(() => parseRequestId(bad), { status: 400 })
  }
})

test('two baskets match only with the same items and quantities', () => {
  const a = [{ productId: 1, quantity: 2 }, { productId: 4, quantity: 1 }]
  assert.ok(sameLines(a, structuredClone(a)))
  assert.ok(!sameLines(a, a.slice(0, 1)))
  assert.ok(!sameLines(a, [{ productId: 1, quantity: 3 }, a[1]]))
})
