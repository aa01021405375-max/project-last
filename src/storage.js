export function writeJsonEntries(storage, entries) {
  const previous = new Map()
  try {
    entries.forEach(([key]) => previous.set(key, storage.getItem(key)))
    entries.forEach(([key, value]) => storage.setItem(key, JSON.stringify(value)))
    return { ok: true }
  } catch (error) {
    let rollbackFailed = false
    previous.forEach((value, key) => {
      try {
        if (value === null) storage.removeItem(key)
        else storage.setItem(key, value)
      } catch {
        rollbackFailed = true
      }
    })
    return { ok: false, error, rollbackFailed }
  }
}
