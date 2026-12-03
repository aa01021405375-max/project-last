import assert from 'node:assert/strict'
import test from 'node:test'
import { writeJsonEntries } from './storage.js'

function createStorage(initial = {}, failOnKey = '') {
  const values = new Map(Object.entries(initial))
  return {
    values,
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {
      if (key === failOnKey && !this.failed) {
        this.failed = true
        throw new Error('quota exceeded')
      }
      values.set(key, value)
    },
    removeItem: key => values.delete(key),
  }
}

test('writes all related records when storage succeeds', () => {
  const storage = createStorage()
  const result = writeJsonEntries(storage, [['products', [{ id: 'p1' }]], ['sales', []]])

  assert.deepEqual(result, { ok: true })
  assert.equal(storage.values.get('products'), '[{"id":"p1"}]')
  assert.equal(storage.values.get('sales'), '[]')
})

test('rolls back earlier writes when a later localStorage write fails', () => {
  const storage = createStorage({ products: '[{"id":"old"}]', sales: '[]' }, 'sales')
  const result = writeJsonEntries(storage, [['products', [{ id: 'new' }]], ['sales', [{ id: 's1' }]]])

  assert.equal(result.ok, false)
  assert.equal(result.rollbackFailed, false)
  assert.equal(storage.values.get('products'), '[{"id":"old"}]')
  assert.equal(storage.values.get('sales'), '[]')
})
