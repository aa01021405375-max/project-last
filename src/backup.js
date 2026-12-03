import { normalizeProductImage } from './product-image.js'

const isNonNegativeNumber = value => Number.isFinite(value) && value >= 0
const isDate = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}

function validateProducts(value) {
  if (!Array.isArray(value)) throw new Error('상품 목록 형식이 올바르지 않습니다.')
  const ids = new Set()
  return value.map(product => {
    if (!product || typeof product !== 'object') throw new Error('상품 데이터 형식이 올바르지 않습니다.')
    const id = String(product.id ?? '')
    const feeRate = product.feeRate ?? 0
    if (!id.trim() || ids.has(id)) throw new Error('상품 ID가 비어 있거나 중복되었습니다.')
    if (typeof product.name !== 'string' || !product.name.trim() || typeof product.category !== 'string' || !product.category.trim()) {
      throw new Error('상품명 또는 카테고리를 확인해주세요.')
    }
    if (![product.cost, product.price, product.shipping, product.fee, feeRate, product.stock].every(isNonNegativeNumber)) {
      throw new Error(`"${product.name}" 상품의 금액 또는 재고 값이 올바르지 않습니다.`)
    }
    if (product.price <= 0 || feeRate >= 100 || !Number.isInteger(product.stock)) {
      throw new Error(`"${product.name}" 상품의 판매가, 수수료율 또는 재고 값을 확인해주세요.`)
    }
    const minStock = product.minStock ?? 10
    if (!Number.isInteger(minStock) || minStock < 0) throw new Error(`"${product.name}" 상품의 최소 재고 수량이 올바르지 않습니다.`)
    ids.add(id)
    return {
      ...product,
      id,
      name: product.name.trim(),
      category: product.category.trim(),
      description: typeof product.description === 'string' ? product.description.slice(0, 500) : '',
      image: normalizeProductImage(product.image),
      feeRate,
      minStock,
      createdAt: typeof product.createdAt === 'string' && Number.isFinite(Date.parse(product.createdAt)) ? product.createdAt : '',
    }
  })
}

function validateSales(value, products) {
  if (!Array.isArray(value)) throw new Error('판매 기록 형식이 올바르지 않습니다.')
  const productIds = new Set(products.map(product => product.id))
  const ids = new Set()
  return value.map(sale => {
    if (!sale || typeof sale !== 'object') throw new Error('판매 기록 데이터 형식이 올바르지 않습니다.')
    const id = String(sale.id ?? '')
    const productId = String(sale.productId ?? '')
    if (!id.trim() || ids.has(id)) throw new Error('판매 기록 ID가 비어 있거나 중복되었습니다.')
    if (!productIds.has(productId)) throw new Error('판매 기록에 연결된 상품이 없습니다.')
    if (!Number.isInteger(sale.quantity) || sale.quantity < 1 || !isDate(sale.date)) {
      throw new Error('판매 기록의 수량 또는 날짜가 올바르지 않습니다.')
    }
    const snapshotFields = ['unitPrice', 'unitCost', 'unitShipping', 'unitFee', 'unitFeeRate']
    for (const field of snapshotFields) {
      if (sale[field] !== undefined && !isNonNegativeNumber(sale[field])) {
        throw new Error('판매 당시 금액 정보가 올바르지 않습니다.')
      }
    }
    if (sale.unitPrice !== undefined && sale.unitPrice <= 0) throw new Error('판매 당시 판매 가격을 확인해주세요.')
    if (sale.unitFeeRate !== undefined && sale.unitFeeRate >= 100) throw new Error('판매 당시 수수료율을 확인해주세요.')
    ids.add(id)
    return { ...sale, id, productId }
  })
}

function validateGoals(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('목표 데이터 형식이 올바르지 않습니다.')
  for (const field of ['revenue', 'netProfit']) {
    if (!Number.isSafeInteger(value[field]) || value[field] < 0) throw new Error('목표 금액은 0 이상의 정수여야 합니다.')
  }
  return { revenue: value.revenue, netProfit: value.netProfit }
}

function validateStockAlertThreshold(value) {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error('재고 알림 기준은 0 이상의 정수여야 합니다.')
  }
  return value
}

function validateHistory(value) {
  if (!Array.isArray(value)) throw new Error('재고 변경 기록 형식이 올바르지 않습니다.')
  return value.map(event => {
    if (!event || typeof event !== 'object'
      || typeof event.id !== 'string'
      || typeof event.productId !== 'string'
      || !event.productId
      || typeof event.productName !== 'string'
      || typeof event.action !== 'string'
      || !Number.isInteger(event.delta)
      || typeof event.createdAt !== 'string'
      || !Number.isFinite(Date.parse(event.createdAt))) {
      throw new Error('재고 변경 기록에 올바르지 않은 항목이 있습니다.')
    }
    return event
  })
}

export function validateBackup(input, current) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || input.schemaVersion !== 1) {
    throw new Error('지원하지 않는 백업 파일입니다.')
  }
  if (!['products', 'sales', 'all'].includes(input.kind)) throw new Error('백업 파일의 종류를 확인할 수 없습니다.')

  const products = input.kind === 'sales'
    ? current.products
    : validateProducts(input.products)
  const sales = input.kind === 'products'
    ? validateSales(current.sales, products)
    : validateSales(input.sales, products)
  const goals = input.kind === 'all' ? validateGoals(input.goals) : current.goals
  const inventoryHistory = input.kind === 'all'
    ? validateHistory(input.inventoryHistory)
    : current.inventoryHistory.filter(event => products.some(product => product.id === event.productId))
  const stockAlertThreshold = input.kind === 'all' && input.stockAlertThreshold !== undefined
    ? validateStockAlertThreshold(input.stockAlertThreshold)
    : Number.isSafeInteger(current.stockAlertThreshold) && current.stockAlertThreshold >= 0
      ? current.stockAlertThreshold
      : 10

  return { products, sales, goals, inventoryHistory, stockAlertThreshold }
}

export function toCsv(rows) {
  return `\ufeff${rows.map(row => row.map(value => {
    const raw = String(value ?? '')
    const text = typeof value === 'string' && /^[\t\r ]*[=+\-@]/.test(raw) ? `'${raw}` : raw
    return `"${text.replace(/"/g, '""')}"`
  }).join(',')).join('\r\n')}`
}
