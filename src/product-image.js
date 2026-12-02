export const MAX_PRODUCT_IMAGE_DATA_URL_LENGTH = 240_000

const maxUploadBytes = 10 * 1024 * 1024
const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])
const dataUrlPattern = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/

export function normalizeProductImage(value) {
  return typeof value === 'string'
    && value.length <= MAX_PRODUCT_IMAGE_DATA_URL_LENGTH
    && dataUrlPattern.test(value)
    ? value
    : ''
}

export async function compressProductImage(file) {
  if (!file || !allowedTypes.has(file.type)) {
    throw new Error('JPG, PNG 또는 WebP 사진을 선택해주세요.')
  }
  if (!Number.isFinite(file.size) || file.size > maxUploadBytes) {
    throw new Error('사진은 10MB 이하만 등록할 수 있습니다.')
  }
  if (typeof createImageBitmap !== 'function') {
    throw new Error('이 브라우저에서는 사진을 처리할 수 없습니다.')
  }

  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('사진 파일을 열 수 없습니다. 다른 파일을 선택해주세요.')
  }

  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('사진 편집 공간을 준비하지 못했습니다.')

    let scale = Math.min(1, 720 / Math.max(bitmap.width, bitmap.height))
    while (scale >= 0.2) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

      for (const quality of [0.82, 0.68, 0.54, 0.42]) {
        const image = canvas.toDataURL('image/webp', quality)
        if (image.length <= MAX_PRODUCT_IMAGE_DATA_URL_LENGTH && normalizeProductImage(image)) {
          return image
        }
      }
      scale *= 0.8
    }

    throw new Error('사진 용량을 충분히 줄이지 못했습니다. 더 작은 사진을 선택해주세요.')
  } finally {
    bitmap.close()
  }
}
