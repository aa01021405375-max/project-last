import assert from 'node:assert/strict'
import test from 'node:test'
import { analyzeInsights, calculateBreakEven, monthlyPerformance } from './insights.js'

const products = [
  { id: 'a', name: '수익 상품', price: 1000, cost: 500, shipping: 100, fee: 20, feeRate: 10, stock: 2, minStock: 3 },
  { id: 'b', name: '손실 상품', price: 500, cost: 600, shipping: 0, fee: 0, feeRate: 0, stock: 10, minStock: 2 },
]

const sales = [
  { id: 's1', productId: 'a', quantity: 2, date: '2026-03-10', unitPrice: 1000, unitCost: 500, unitShipping: 100, unitFee: 20, unitFeeRate: 10 },
  { id: 's2', productId: 'b', quantity: 1, date: '2026-03-11', unitPrice: 500, unitCost: 600, unitShipping: 0, unitFee: 0, unitFeeRate: 0 },
]

test('aggregates month sales from sale-time cost snapshots', () => {
  assert.deepEqual(monthlyPerformance(sales, products, '2026-03'), {
    revenue: 2500,
    netProfit: 460,
    quantity: 3,
  })
})

test('break-even quantity rounds up and rejects non-positive contribution', () => {
  assert.deepEqual(calculateBreakEven(products[0], 1000), { contribution: 280, units: 4 })
  assert.deepEqual(calculateBreakEven(products[1], 1000), { contribution: -100, units: null })
  assert.equal(calculateBreakEven(products[0], -1), null)
})

test('insights report only products and inventory conditions supported by saved data', () => {
  const insights = analyzeInsights(products, sales, new Date(2026, 2, 15))

  assert.equal(insights.bestSeller.product.id, 'a')
  assert.equal(insights.highestProfit.id, 'a')
  assert.equal(insights.highestSalesProfit.product.id, 'a')
  assert.deepEqual(insights.lossProducts.map(product => product.id), ['b'])
  assert.deepEqual(insights.lowStock.map(product => product.id), ['a'])
  assert.equal(insights.increasing, null)
  assert.equal(insights.decreasing, null)
  assert.ok(insights.recommendations.some(item => item.includes('재고')))
})

test('does not invent sales insights when no sale data exists', () => {
  const insights = analyzeInsights(products, [], new Date(2026, 2, 15))

  assert.equal(insights.bestSeller, null)
  assert.equal(insights.highestProfit.id, 'a')
  assert.equal(insights.highestSalesProfit, null)
  assert.equal(insights.hasSalesData, false)
  assert.ok(insights.recommendations.some(item => item.includes('판매 기록이 없어')))
})

test('estimates remaining target sales only from positive current-month sale profit', () => {
  const withData = analyzeInsights(products, sales, new Date(2026, 2, 15), { netProfit: 1000 })
  const noData = analyzeInsights(products, [], new Date(2026, 2, 15), { netProfit: 1000 })

  assert.ok(withData.recommendations.some(item => item.includes('약 2개 추가 판매')))
  assert.ok(noData.recommendations.some(item => item.includes('양수인 판매 실적이 쌓인 뒤')))
})
