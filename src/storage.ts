const damagedKeys = new Set<string>()
export const STORAGE_ERROR_EVENT = 'socialy-storage-error'
let currentStorageError = ''

function reportStorageError(message: string) {
  currentStorageError = message
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(STORAGE_ERROR_EVENT, { detail: message }))
}

export function getStorageError() { return currentStorageError }

export function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    try { return JSON.parse(raw) as T } catch {
      damagedKeys.add(key)
      // Preserve the original bytes for manual recovery; never auto-replace this key.
      try { if (localStorage.getItem(`${key}.recovery`) === null) localStorage.setItem(`${key}.recovery`, raw) } catch { /* Best effort only. */ }
      reportStorageError(`Saved data for “${key}” could not be read. It has been preserved; changes to this data cannot be saved until it is recovered.`)
      return fallback
    }
  } catch {
    reportStorageError('Browser storage is unavailable. Socialy may not be able to preserve your changes.')
    return fallback
  }
}

export function writeStored(key: string, value: unknown): boolean {
  if (damagedKeys.has(key)) return false
  try {
    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
    return true
  } catch {
    reportStorageError('Browser storage is full or unavailable. Your latest change may not persist after refresh.')
    return false
  }
}

export function isStoredKeyDamaged(key: string) { return damagedKeys.has(key) }
