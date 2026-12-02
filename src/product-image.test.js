import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_PRODUCT_IMAGE_DATA_URL_LENGTH, compressProductImage, normalizeProductImage } from './product-image.js'

test('normalizes only small base64 raster images', () => {
  assert.equal(normalizeProductImage('data:image/webp;base64,AAAA'), 'data:image/webp;base64,AAAA')
  assert.equal(normalizeProductImage('https://example.com/image.jpg'), '')
  assert.equal(normalizeProductImage('data:image/svg+xml;base64,AAAA'), '')
  assert.equal(normalizeProductImage(`data:image/png;base64,${'A'.repeat(MAX_PRODUCT_IMAGE_DATA_URL_LENGTH)}`), '')
})

test('rejects unsupported and oversized image files before decoding', async () => {
  await assert.rejects(compressProductImage({ type: 'image/svg+xml', size: 10 }), /JPG, PNG 또는 WebP/)
  await assert.rejects(compressProductImage({ type: 'image/png', size: 10 * 1024 * 1024 + 1 }), /10MB 이하/)
})
