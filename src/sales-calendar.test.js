import assert from 'node:assert/strict'
import test from 'node:test'
import { buildMonthGrid, summarizeSalesByDate } from './sales-calendar.js'

test('builds a correctly padded calendar grid for a leap February', () => {
  const days = buildMonthGrid(2024, 1)

  assert.equal(days.length, 35)
  assert.deepEqual(days.slice(0, 4), [null, null, null, null])
  assert.equal(days[4], '2024-02-01')
  assert.equal(days[32], '2024-02-29')
  assert.deepEqual(days.slice(-2), [null, null])
})

test('aggregates daily sale records and revenue without merging dates', () => {
  const summary = summarizeSalesByDate([
    { date: '2026-12-01', revenue: 1200 },
    { date: '2026-12-01', revenue: 800 },
    { date: '2026-12-02', revenue: 500 },
  ], sale => sale.revenue)

  assert.deepEqual(summary.get('2026-12-01'), { count: 2, revenue: 2000 })
  assert.deepEqual(summary.get('2026-12-02'), { count: 1, revenue: 500 })
})

test('rejects invalid month or non-finite revenue', () => {
  assert.throws(() => buildMonthGrid(2026, 12), /달력 연도와 월/)
  assert.throws(() => summarizeSalesByDate([{ date: '2026-12-01' }], () => NaN), /유효한 숫자/)
})
