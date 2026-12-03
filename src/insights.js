import { margin, profit } from './finance.js'

const dateString = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

function saleProductValues(sale, product) {
  return {
    price: Number.isFinite(sale.unitPrice) ? sale.unitPrice : product.price,
    cost: Number.isFinite(sale.unitCost) ? sale.unitCost : product.cost,
    shipping: Number.isFinite(sale.unitShipping) ? sale.unitShipping : product.shipping,
    fee: Number.isFinite(sale.unitFee) ? sale.unitFee : product.fee,
    feeRate: Number.isFinite(sale.unitFeeRate) ? sale.unitFeeRate : product.feeRate ?? 0,
  }
}

export function monthlyPerformance(sales, products, month) {
  const productMap = products instanceof Map
    ? products
    : new Map(products.map(product => [product.id, product]))
  const result = { revenue: 0, netProfit: 0, quantity: 0 }

  sales.forEach(sale => {
    if (sale.date.slice(0, 7) !== month) return
    const product = productMap.get(sale.productId)
    if (!product) return
    const values = saleProductValues(sale, product)
    result.revenue += values.price * sale.quantity
    result.netProfit += profit(values, values.price) * sale.quantity
    result.quantity += sale.quantity
  })

  return result
}

export function calculateBreakEven(product, fixedCost) {
  if (!product || !Number.isFinite(fixedCost) || fixedCost < 0) return null
  const contribution = profit(product)
  if (contribution <= 0) return { contribution, units: null }
  return { contribution, units: Math.ceil(fixedCost / contribution) }
}

export function analyzeInsights(products, sales, now = new Date(), goals = { netProfit: 0 }) {
  const productMap = new Map(products.map(product => [product.id, product]))
  const stats = new Map(products.map(product => [product.id, {
    product,
    quantity: 0,
    netProfit: 0,
  }]))

  sales.forEach(sale => {
    const product = productMap.get(sale.productId)
    const stat = stats.get(sale.productId)
    if (!product || !stat) return
    const values = saleProductValues(sale, product)
    stat.quantity += sale.quantity
    stat.netProfit += profit(values, values.price) * sale.quantity
  })

  const allStats = [...stats.values()]
  const soldStats = allStats.filter(stat => stat.quantity > 0)
  const highestProfitProduct = [...products].sort((a, b) => profit(b) - profit(a))[0] ?? null
  const byQuantity = (a, b) => b.quantity - a.quantity
  const byProfit = (a, b) => b.netProfit - a.netProfit
  const lowStock = products.filter(product => product.stock <= (product.minStock ?? 10))
  const lossProducts = products.filter(product => profit(product) < 0)
  const lowProfitProducts = products.filter(product => {
    const rate = margin(product)
    return profit(product) >= 0 && rate < 10
  })
  const marginLeader = [...products].sort((a, b) => margin(b) - margin(a))[0] ?? null
  const categoryMargins = new Map()
  products.forEach(product => {
    const category = categoryMargins.get(product.category) ?? { total: 0, count: 0 }
    category.total += margin(product)
    category.count += 1
    categoryMargins.set(product.category, category)
  })
  const categoryLeader = [...categoryMargins.entries()]
    .filter(([, value]) => value.count >= 2)
    .map(([category, value]) => ({ category, average: value.total / value.count, count: value.count }))
    .sort((a, b) => b.average - a.average)[0] ?? null
  const end = dateString(now)
  const recentStartDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29)
  const previousStartDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 59)
  const recentStart = dateString(recentStartDate)
  const previousStart = dateString(previousStartDate)
  const month = end.slice(0, 7)
  const currentPerformance = monthlyPerformance(sales, productMap, month)
  const recentQuantities = new Map()
  const previousQuantities = new Map()

  sales.forEach(sale => {
    if (sale.date >= recentStart && sale.date <= end) {
      recentQuantities.set(sale.productId, (recentQuantities.get(sale.productId) ?? 0) + sale.quantity)
    } else if (sale.date >= previousStart && sale.date < recentStart) {
      previousQuantities.set(sale.productId, (previousQuantities.get(sale.productId) ?? 0) + sale.quantity)
    }
  })

  const trends = [...previousQuantities.entries()]
    .map(([productId, previous]) => ({
      product: productMap.get(productId),
      previous,
      recent: recentQuantities.get(productId) ?? 0,
    }))
    .filter(item => item.product)
  const increasing = trends.filter(item => item.recent > item.previous).sort((a, b) => (b.recent - b.previous) - (a.recent - a.previous))[0] ?? null
  const decreasing = trends.filter(item => item.recent < item.previous).sort((a, b) => (a.recent - a.previous) - (b.recent - b.previous))[0] ?? null

  const recommendations = []
  lowProfitProducts.forEach(product => recommendations.push(`${product.name}의 예상 수익률이 ${margin(product).toFixed(1)}%입니다. 판매가와 입력 비용을 검토하세요.`))
  lowStock.forEach(product => recommendations.push(`${product.name} 재고가 설정한 최소 수량(${product.minStock ?? 10}개) 이하입니다.`))
  if (decreasing) recommendations.push(`${decreasing.product.name}의 최근 30일 판매량이 직전 30일보다 감소했습니다. 판매 추이를 확인하세요.`)
  if (marginLeader && margin(marginLeader) > 0) {
    recommendations.push(`현재 입력 비용 기준 수익률이 가장 높은 상품은 ${marginLeader.name}(${margin(marginLeader).toFixed(1)}%)입니다.`)
  }
  if (categoryLeader && categoryLeader.average > 0) {
    recommendations.push(`${categoryLeader.category} 카테고리 ${categoryLeader.count}개 상품의 평균 예상 수익률이 ${categoryLeader.average.toFixed(1)}%로 가장 높습니다.`)
  }
  if (Number.isSafeInteger(goals.netProfit) && goals.netProfit > currentPerformance.netProfit) {
    let positiveProfit = 0
    let positiveQuantity = 0
    sales.forEach(sale => {
      if (sale.date.slice(0, 7) !== month) return
      const product = productMap.get(sale.productId)
      if (!product) return
      const values = saleProductValues(sale, product)
      const unitProfit = profit(values, values.price)
      if (unitProfit <= 0) return
      positiveProfit += unitProfit * sale.quantity
      positiveQuantity += sale.quantity
    })
    if (positiveQuantity) {
      const additional = Math.ceil((goals.netProfit - currentPerformance.netProfit) / (positiveProfit / positiveQuantity))
      recommendations.push(`이번 달 순이익 목표까지 약 ${additional.toLocaleString('ko-KR')}개 추가 판매가 필요합니다. 이번 달 수익이 양수인 판매의 평균 이익으로 계산한 예상치입니다.`)
    } else {
      recommendations.push('이번 달 순이익 목표까지 필요한 판매량은 양수인 판매 실적이 쌓인 뒤 계산할 수 있습니다.')
    }
  }
  if (!sales.length) recommendations.push('판매 기록이 없어 판매량 순위와 증감 추세를 분석할 수 없습니다.')

  return {
    bestSeller: [...soldStats].sort(byQuantity)[0] ?? null,
    highestProfit: highestProfitProduct,
    highestSalesProfit: [...soldStats].sort(byProfit)[0] ?? null,
    highestMargin: marginLeader,
    categoryLeader,
    lowProfitProducts,
    lossProducts,
    lowStock,
    increasing,
    decreasing,
    recommendations,
    hasSalesData: sales.length > 0,
  }
}
