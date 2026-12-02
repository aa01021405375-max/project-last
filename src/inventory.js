export function applySaleInventory(products, previousSale, nextSale) {
  const changes = new Map()

  if (previousSale) {
    if (!Number.isInteger(previousSale.quantity) || previousSale.quantity <= 0) {
      return { ok: false, reason: 'invalid-sale' }
    }
    if (!products.some(product => product.id === previousSale.productId)) {
      return { ok: false, reason: 'missing-product' }
    }
    changes.set(previousSale.productId, previousSale.quantity)
  }

  if (nextSale) {
    if (!Number.isInteger(nextSale.quantity) || nextSale.quantity <= 0) {
      return { ok: false, reason: 'invalid-sale' }
    }
    if (!products.some(product => product.id === nextSale.productId)) {
      return { ok: false, reason: 'missing-product' }
    }
    changes.set(
      nextSale.productId,
      (changes.get(nextSale.productId) ?? 0) - nextSale.quantity,
    )
  }

  const nextProducts = products.map(product => ({
    ...product,
    stock:product.stock+(changes.get(product.id)??0),
  }))
  const invalidProduct = nextProducts.find(product => product.stock < 0)
  if (invalidProduct) {
    const originalProduct=products.find(product=>product.id===invalidProduct.id)
    const restoredQuantity=previousSale?.productId===invalidProduct.id?previousSale.quantity:0
    return {
      ok: false,
      reason: 'insufficient-stock',
      productId: invalidProduct.id,
      available: originalProduct.stock+restoredQuantity,
    }
  }

  return { ok: true, products: nextProducts }
}
