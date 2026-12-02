import assert from 'node:assert/strict'
import test from 'node:test'
import { feeAtPrice, margin, priceForTargetMargin, profit } from './finance.js'

const product = {
  cost: 500,
  price: 1000,
  shipping: 100,
  fee: 20,
  feeRate: 10,
}

test('computes net profit and margin using fixed and price-based fees', () => {
  assert.equal(feeAtPrice(product), 120)
  assert.equal(profit(product), 280)
  assert.ok(Math.abs(margin(product) - 28) < 1e-10)
})

test('treats products saved before percentage fees as fixed-fee only', () => {
  const legacyProduct = { cost: 500, price: 1000, shipping: 100, fee: 20 }

  assert.equal(feeAtPrice(legacyProduct), 20)
  assert.equal(profit(legacyProduct), 380)
  assert.equal(priceForTargetMargin(legacyProduct, 20), 775)
})

test('recommends a whole-won price that reaches the requested margin', () => {
  const price = priceForTargetMargin(product, 30)

  assert.equal(price, 1034)
  assert.ok(margin(product, price) >= 30)
})

test('handles a zero selling price without dividing by zero', () => {
  assert.equal(profit(product, 0), -620)
  assert.equal(margin(product, 0), 0)
})

test('rejects target margins that cannot be reached with the fee rate', () => {
  assert.equal(priceForTargetMargin({ ...product, feeRate: 70 }, 30), null)
  assert.equal(priceForTargetMargin(product, 100), null)
})
