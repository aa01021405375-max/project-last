const pad = value => String(value).padStart(2, '0')

export function buildMonthGrid(year, month) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 0 || month > 11) {
    throw new RangeError('달력 연도와 월을 확인해주세요.')
  }

  const firstWeekday = new Date(year, month, 1).getDay()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const cellCount = Math.ceil((firstWeekday + daysInMonth) / 7) * 7

  return Array.from({ length: cellCount }, (_, index) => {
    const day = index - firstWeekday + 1
    if (day < 1 || day > daysInMonth) return null
    return `${year}-${pad(month + 1)}-${pad(day)}`
  })
}

export function summarizeSalesByDate(sales, revenueForSale) {
  if (!Array.isArray(sales) || typeof revenueForSale !== 'function') {
    throw new TypeError('판매 기록과 매출 계산 함수를 확인해주세요.')
  }

  return sales.reduce((summary, sale) => {
    const revenue = revenueForSale(sale)
    if (!Number.isFinite(revenue)) throw new TypeError('판매 매출은 유효한 숫자여야 합니다.')

    const day = summary.get(sale.date) ?? { count: 0, revenue: 0 }
    day.count += 1
    day.revenue += revenue
    summary.set(sale.date, day)
    return summary
  }, new Map())
}
