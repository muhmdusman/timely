/**
 * Decouples writers from the sync engine. The repository calls
 * `scheduleSync()` after every local write; the engine registers the handler.
 */

let handler: (() => void) | null = null
let timer: ReturnType<typeof setTimeout> | null = null

export function registerSyncHandler(next: (() => void) | null) {
  handler = next
}

export function scheduleSync(delay = 350) {
  if (!handler) return
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    timer = null
    handler?.()
  }, delay)
}
