import assert from 'node:assert/strict'
import test from 'node:test'
import { applySaleInventory } from './inventory.js'

const products = [
  { id: 'a', stock: 5 },
  { id: 'b', stock: 3 },
]

test('deducts inventory once when recording a sale', () => {
  const result = applySaleInventory(products, null, { productId: 'a', quantity: 2 })

  assert.equal(result.ok, true)
  assert.deepEqual(result.products, [
    { id: 'a', stock: 3 },
    { id: 'b', stock: 3 },
  ])
  assert.deepEqual(products[0], { id: 'a', stock: 5 })
})

test('applies only the quantity difference when editing a sale', () => {
  const result = applySaleInventory(
    [{ id: 'a', stock: 3 }],
    { productId: 'a', quantity: 2 },
    { productId: 'a', quantity: 4 },
  )

  assert.deepEqual(result.products, [{ id: 'a', stock: 1 }])
})

test('restores the original product and deducts the newly selected product', () => {
  const result = applySaleInventory(
    products,
    { productId: 'a', quantity: 2 },
    { productId: 'b', quantity: 2 },
  )

  assert.deepEqual(result.products, [
    { id: 'a', stock: 7 },
    { id: 'b', stock: 1 },
  ])
})

test('rejects insufficient stock without changing the input products', () => {
  const initial = [{ id: 'a', stock: 3 }]
  const result = applySaleInventory(
    initial,
    { productId: 'a', quantity: 2 },
    { productId: 'a', quantity: 6 },
  )

  assert.deepEqual(result, {
    ok: false,
    reason: 'insufficient-stock',
    productId: 'a',
    available: 5,
  })
  assert.deepEqual(initial, [{ id: 'a', stock: 3 }])
})

test('restores stock when deleting a sale', () => {
  const result = applySaleInventory(
    [{ id: 'a', stock: 3 }],
    { productId: 'a', quantity: 2 },
    null,
  )

  assert.deepEqual(result.products, [{ id: 'a', stock: 5 }])
})
