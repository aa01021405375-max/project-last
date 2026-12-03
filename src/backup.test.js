import assert from 'node:assert/strict'
import test from 'node:test'
import { toCsv, validateBackup } from './backup.js'

const current = {
  products: [{ id: 'p1', name: '기존 상품', category: '리빙', cost: 100, price: 200, shipping: 0, fee: 0, feeRate: 0, stock: 5, minStock: 2 }],
  sales: [],
  goals: { revenue: 0, netProfit: 0 },
  inventoryHistory: [],
}

test('validates and normalizes a complete backup before restore', () => {
  const restored = validateBackup({
    schemaVersion: 1,
    kind: 'all',
    products: [{ ...current.products[0], id: 5, minStock: undefined }],
    sales: [{ id: 's1', productId: 5, quantity: 1, date: '2026-03-10' }],
    goals: { revenue: 1000, netProfit: 200 },
    inventoryHistory: [],
  }, current)

  assert.equal(restored.products[0].id, '5')
  assert.equal(restored.products[0].minStock, 10)
  assert.equal(restored.sales[0].productId, '5')
  assert.deepEqual(restored.goals, { revenue: 1000, netProfit: 200 })
  assert.equal(restored.stockAlertThreshold, 10)
})

test('restores a validated stock alert threshold from full backups', () => {
  const restored = validateBackup({
    schemaVersion: 1,
    kind: 'all',
    products: current.products,
    sales: [],
    goals: current.goals,
    inventoryHistory: [],
    stockAlertThreshold: 4,
  }, { ...current, stockAlertThreshold: 10 })

  assert.equal(restored.stockAlertThreshold, 4)
  assert.throws(() => validateBackup({
    schemaVersion: 1,
    kind: 'all',
    products: current.products,
    sales: [],
    goals: current.goals,
    inventoryHistory: [],
    stockAlertThreshold: -1,
  }, current), /재고 알림 기준/)
})

test('rejects invalid sale links and malformed data without partial restore', () => {
  assert.throws(() => validateBackup({
    schemaVersion: 1,
    kind: 'all',
    products: current.products,
    sales: [{ id: 's1', productId: 'missing', quantity: 1, date: '2026-03-10' }],
    goals: current.goals,
    inventoryHistory: [],
  }, current), /연결된 상품/)
  assert.throws(() => validateBackup({ schemaVersion: 99, kind: 'all' }, current), /지원하지 않는/)
})

test('quotes and escapes CSV values', () => {
  assert.equal(toCsv([['상품명', '수량'], ['머그, "도자기"', 2]]), '\ufeff"상품명","수량"\r\n"머그, ""도자기""","2"')
  assert.equal(toCsv([['상품명'], ['=HYPERLINK("https://example.com")']]), '\ufeff"상품명"\r\n"\'=HYPERLINK(""https://example.com"")"')
})
