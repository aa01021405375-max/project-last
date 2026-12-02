export function feeAtPrice(product, price = product.price) {
  const fixedFee = Number.isFinite(product.fee) ? product.fee : 0
  const feeRate = Number.isFinite(product.feeRate) ? product.feeRate : 0
  return fixedFee + price * feeRate / 100
}

export function profit(product, price = product.price) {
  return price - product.cost - product.shipping - feeAtPrice(product, price)
}

export function margin(product, price = product.price) {
  return price > 0 ? profit(product, price) / price * 100 : 0
}

export function priceForTargetMargin(product, targetMargin) {
  if (!Number.isFinite(targetMargin) || targetMargin < 0 || targetMargin >= 100) return null

  const feeRate = Number.isFinite(product.feeRate) ? product.feeRate : 0
  const denominator = 1 - (targetMargin + feeRate) / 100
  if (denominator <= 0) return null

  const fixedCosts = product.cost + product.shipping + (Number.isFinite(product.fee) ? product.fee : 0)
  return Math.max(1, Math.ceil(fixedCosts / denominator))
}
