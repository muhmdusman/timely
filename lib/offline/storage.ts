/**
 * Low level local storage for Timely.
 *
 * IndexedDB is the primary backend. When it is unavailable (some private
 * browsing modes, blocked storage) we fall back to an in-memory backend with
 * the same API, so the app keeps working online without offline persistence.
 *
 * The database name is kept from v1 ("ghanto-hisaab-offline") so that data a
 * user saved offline with the old app is migrated instead of lost.
 */

import { isDateKey } from '@/lib/date'
import { normalizeTag } from '@/lib/tags'
import { entryKey, nextSeq, outboxKey, savedTagKey, uuid } from './keys'
import type { OutboxItem, OutboxKind, OutboxOp, StorageMode } from './types'

export type StoreName = 'entries' | 'tags' | 'habits' | 'habit_entries' | 'outbox' | 'meta'
export type Key = string | number | (string | number)[]
export type KeyRange = { only: Key } | { lower: Key; upper: Key }

interface StoreSchema {
  keyPath: string
  indexes: Record<string, string | string[]>
}

export const SCHEMA: Record<StoreName, StoreSchema> = {
  entries: { keyPath: 'key', indexes: { user_date: ['userId', 'date'] } },
  tags: { keyPath: 'key', indexes: { userId: 'userId' } },
  habits: { keyPath: 'id', indexes: { userId: 'userId' } },
  habit_entries: { keyPath: 'key', indexes: { user_date: ['userId', 'date'], habitId: 'habitId' } },
  outbox: { keyPath: 'key', indexes: { userId: 'userId' } },
  meta: { keyPath: 'key', indexes: { userId: 'userId' } },
}

export const ALL_STORES = Object.keys(SCHEMA) as StoreName[]

export interface Tx {
  get<T>(store: StoreName, key: Key): Promise<T | undefined>
  getAll<T>(store: StoreName): Promise<T[]>
  getAllByIndex<T>(store: StoreName, index: string, range: KeyRange): Promise<T[]>
  getKeysByIndex(store: StoreName, index: string, range: KeyRange): Promise<Key[]>
  put(store: StoreName, value: object): Promise<void>
  delete(store: StoreName, key: Key): Promise<void>
}

export interface StorageBackend {
  mode: StorageMode
  /** Callbacks may only await operations on `tx`; awaiting anything else would end an IndexedDB transaction early. */
  read<R>(stores: StoreName[], fn: (tx: Tx) => Promise<R>): Promise<R>
  write<R>(stores: StoreName[], fn: (tx: Tx) => Promise<R>): Promise<R>
}

/** Range covering every record of one user in a `[userId, date]` index. */
export function userRange(userId: string): KeyRange {
  return { lower: [userId, ''], upper: [userId, '\uffff'] }
}

// ---------------------------------------------------------------------------
// Storage health, surfaced in the UI
// ---------------------------------------------------------------------------

export interface StorageHealth {
  mode: StorageMode | 'pending'
  /** Another tab with an older version is holding the database open. */
  blocked: boolean
  /** Another tab upgraded the database; this tab must reload. */
  outdated: boolean
}

let health: StorageHealth = { mode: 'pending', blocked: false, outdated: false }
const healthListeners = new Set<() => void>()

function setHealth(patch: Partial<StorageHealth>) {
  health = { ...health, ...patch }
  healthListeners.forEach((listener) => listener())
}

export function getStorageHealth(): StorageHealth {
  return health
}

export function subscribeStorageHealth(listener: () => void): () => void {
  healthListeners.add(listener)
  return () => healthListeners.delete(listener)
}

// ---------------------------------------------------------------------------
// IndexedDB backend
// ---------------------------------------------------------------------------

const DB_NAME = 'ghanto-hisaab-offline'
const DB_VERSION = 3

const LEGACY_STORES = {
  pendingEntries: 'pending_entries',
  entryCache: 'hour_entries_cache',
  tagCache: 'user_predefined_tags_cache',
  pendingTags: 'pending_user_tag_actions',
} as const

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function toIDBRange(range: KeyRange): IDBKeyRange {
  return 'only' in range ? IDBKeyRange.only(range.only) : IDBKeyRange.bound(range.lower, range.upper)
}

function legacyItem(
  kind: OutboxKind,
  op: OutboxOp,
  userId: string,
  entityKey: string,
  payload: Record<string, unknown>,
  queuedAt: number
): OutboxItem {
  return {
    key: outboxKey(kind, entityKey),
    kind,
    op,
    userId,
    entityKey,
    payload,
    seq: nextSeq(),
    rev: uuid(),
    queuedAt: queuedAt || Date.now(),
    attempts: 0,
    status: 'pending',
    lastError: null,
  }
}

function cleanTags(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((tag): tag is string => typeof tag === 'string').map(normalizeTag).filter(Boolean)
}

type LegacyRow = Record<string, unknown>

function writeLegacyData(tx: IDBTransaction, data: Record<string, LegacyRow[]>) {
  const entries = tx.objectStore('entries')
  const tags = tx.objectStore('tags')
  const outbox = tx.objectStore('outbox')

  // A failed put must not abort the whole upgrade transaction.
  const safe = (req: IDBRequest) => {
    req.onerror = (event) => {
      event.preventDefault()
      event.stopPropagation()
    }
  }
  const tryWrite = (write: () => IDBRequest) => {
    try {
      safe(write())
    } catch (error) {
      console.warn('[timely] skipped a legacy record during migration', error)
    }
  }

  const isEntryRow = (row: LegacyRow) =>
    typeof row.user_id === 'string' &&
    isDateKey(row.date) &&
    typeof row.hour === 'number' &&
    Number.isInteger(row.hour) &&
    row.hour >= 0 &&
    row.hour < 24

  for (const row of data[LEGACY_STORES.entryCache] ?? []) {
    if (!isEntryRow(row)) continue
    const userId = row.user_id as string
    const date = row.date as string
    const hour = row.hour as number
    tryWrite(() =>
      entries.put({
        key: entryKey(userId, date, hour),
        userId,
        date,
        hour,
        tags: cleanTags(row.tags),
        details: typeof row.details === 'string' && row.details ? row.details : null,
        localUpdatedAt: 0,
      })
    )
  }

  const pendingEntries = (data[LEGACY_STORES.pendingEntries] ?? [])
    .filter(isEntryRow)
    .sort((a, b) => Number(a.timestamp ?? 0) - Number(b.timestamp ?? 0))

  for (const row of pendingEntries) {
    const userId = row.user_id as string
    const date = row.date as string
    const hour = row.hour as number
    const key = entryKey(userId, date, hour)
    const timestamp = Number(row.timestamp ?? Date.now())
    const tagsForRow = cleanTags(row.tags)
    const details = typeof row.details === 'string' && row.details ? row.details : null
    const op: OutboxOp = row.action === 'delete' || tagsForRow.length === 0 ? 'delete' : 'upsert'
    if (op === 'delete') {
      tryWrite(() => entries.delete(key))
    } else {
      tryWrite(() =>
        entries.put({ key, userId, date, hour, tags: tagsForRow, details, localUpdatedAt: timestamp })
      )
    }
    tryWrite(() =>
      outbox.put(
        legacyItem('entry', op, userId, key, op === 'delete' ? { date, hour } : { date, hour, tags: tagsForRow, details }, timestamp)
      )
    )
  }

  for (const row of data[LEGACY_STORES.tagCache] ?? []) {
    if (typeof row.user_id !== 'string' || typeof row.tag !== 'string') continue
    const tag = normalizeTag(row.tag)
    if (!tag) continue
    tryWrite(() =>
      tags.put({ key: savedTagKey(row.user_id as string, tag), userId: row.user_id, tag, createdAt: 0, localUpdatedAt: 0 })
    )
  }

  const pendingTags = (data[LEGACY_STORES.pendingTags] ?? [])
    .filter((row) => typeof row.user_id === 'string' && typeof row.tag === 'string' && normalizeTag(row.tag as string))
    .sort((a, b) => Number(a.timestamp ?? 0) - Number(b.timestamp ?? 0))

  for (const row of pendingTags) {
    const userId = row.user_id as string
    const tag = normalizeTag(row.tag as string)
    const key = savedTagKey(userId, tag)
    const timestamp = Number(row.timestamp ?? Date.now())
    const op: OutboxOp = row.action === 'delete' ? 'delete' : 'upsert'
    if (op === 'delete') tryWrite(() => tags.delete(key))
    else tryWrite(() => tags.put({ key, userId, tag, createdAt: timestamp, localUpdatedAt: timestamp }))
    tryWrite(() => outbox.put(legacyItem('tag', op, userId, key, { tag }, timestamp)))
  }
}

function migrateLegacyStores(db: IDBDatabase, tx: IDBTransaction) {
  const names = Object.values(LEGACY_STORES).filter((name) => db.objectStoreNames.contains(name))
  if (!names.length) return

  const data: Record<string, LegacyRow[]> = {}
  let remaining = names.length

  for (const name of names) {
    const req = tx.objectStore(name).getAll()
    req.onerror = (event) => {
      event.preventDefault()
      data[name] = []
      remaining -= 1
      if (remaining === 0) finish()
    }
    req.onsuccess = () => {
      data[name] = Array.isArray(req.result) ? (req.result as LegacyRow[]) : []
      remaining -= 1
      if (remaining === 0) finish()
    }
  }

  function finish() {
    try {
      writeLegacyData(tx, data)
    } catch (error) {
      console.error('[timely] legacy migration failed', error)
    }
    for (const name of names) {
      if (db.objectStoreNames.contains(name)) db.deleteObjectStore(name)
    }
  }
}

function upgradeSchema(db: IDBDatabase, tx: IDBTransaction) {
  for (const name of ALL_STORES) {
    const schema = SCHEMA[name]
    const store = db.objectStoreNames.contains(name)
      ? tx.objectStore(name)
      : db.createObjectStore(name, { keyPath: schema.keyPath })
    for (const [indexName, keyPath] of Object.entries(schema.indexes)) {
      if (!store.indexNames.contains(indexName)) store.createIndex(indexName, keyPath)
    }
  }
  migrateLegacyStores(db, tx)
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      if (req.transaction) upgradeSchema(req.result, req.transaction)
    }
    req.onblocked = () => setHealth({ blocked: true })
    req.onsuccess = () => {
      settled = true
      const db = req.result
      setHealth({ blocked: false })
      db.onversionchange = () => {
        db.close()
        backendPromise = null
        setHealth({ outdated: true })
      }
      db.onclose = () => {
        backendPromise = null
      }
      resolve(db)
    }
    req.onerror = () => {
      if (!settled) reject(req.error ?? new Error('IndexedDB open failed'))
    }
  })
}

function createIdbBackend(db: IDBDatabase): StorageBackend {
  const run = async <R>(stores: StoreName[], mode: IDBTransactionMode, fn: (tx: Tx) => Promise<R>): Promise<R> => {
    const transaction = db.transaction(stores, mode)
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error ?? new DOMException('Transaction aborted', 'AbortError'))
    })
    // Avoid unhandled rejections if `fn` throws before we await `done`.
    done.catch(() => undefined)

    const api: Tx = {
      get: (store, key) => request(transaction.objectStore(store).get(key as IDBValidKey)),
      getAll: (store) => request(transaction.objectStore(store).getAll()),
      getAllByIndex: (store, index, range) =>
        request(transaction.objectStore(store).index(index).getAll(toIDBRange(range))),
      getKeysByIndex: (store, index, range) =>
        request(transaction.objectStore(store).index(index).getAllKeys(toIDBRange(range))) as Promise<Key[]>,
      put: async (store, value) => {
        await request(transaction.objectStore(store).put(value))
      },
      delete: async (store, key) => {
        await request(transaction.objectStore(store).delete(key as IDBValidKey))
      },
    }

    let result: R
    try {
      result = await fn(api)
    } catch (error) {
      try {
        transaction.abort()
      } catch {
        // Transaction already finished.
      }
      throw error
    }
    await done
    return result
  }

  return {
    mode: 'indexeddb',
    read: (stores, fn) => run(stores, 'readonly', fn),
    write: (stores, fn) => run(stores, 'readwrite', fn),
  }
}

// ---------------------------------------------------------------------------
// In-memory backend
// ---------------------------------------------------------------------------

function compareKeys(a: unknown, b: unknown): number {
  if (Array.isArray(a) && Array.isArray(b)) {
    const length = Math.min(a.length, b.length)
    for (let i = 0; i < length; i += 1) {
      const result = compareKeys(a[i], b[i])
      if (result !== 0) return result
    }
    return a.length - b.length
  }
  if (typeof a === 'number' && typeof b === 'number') return a - b
  const left = String(a)
  const right = String(b)
  return left < right ? -1 : left > right ? 1 : 0
}

function inRange(key: unknown, range: KeyRange): boolean {
  if ('only' in range) return compareKeys(key, range.only) === 0
  return compareKeys(key, range.lower) >= 0 && compareKeys(key, range.upper) <= 0
}

function createMemoryBackend(): StorageBackend {
  const stores = new Map<StoreName, Map<string, Record<string, unknown>>>()
  for (const name of ALL_STORES) stores.set(name, new Map())

  const indexKey = (store: StoreName, index: string, value: Record<string, unknown>) => {
    const path = SCHEMA[store].indexes[index]
    return Array.isArray(path) ? path.map((field) => value[field] as string) : value[path]
  }
  const clone = <T>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T))
  const sortByKey = (store: StoreName, rows: Record<string, unknown>[]) =>
    rows.sort((a, b) => compareKeys(a[SCHEMA[store].keyPath], b[SCHEMA[store].keyPath]))

  const api: Tx = {
    get: async (store, key) => clone(stores.get(store)!.get(String(key)) as never),
    getAll: async (store) => clone(sortByKey(store, Array.from(stores.get(store)!.values()))) as never,
    getAllByIndex: async (store, index, range) =>
      clone(
        sortByKey(
          store,
          Array.from(stores.get(store)!.values()).filter((row) => inRange(indexKey(store, index, row), range))
        )
      ) as never,
    getKeysByIndex: async (store, index, range) =>
      sortByKey(
        store,
        Array.from(stores.get(store)!.values()).filter((row) => inRange(indexKey(store, index, row), range))
      ).map((row) => row[SCHEMA[store].keyPath] as Key),
    put: async (store, value) => {
      const row = clone(value) as Record<string, unknown>
      stores.get(store)!.set(String(row[SCHEMA[store].keyPath]), row)
    },
    delete: async (store, key) => {
      stores.get(store)!.delete(String(key))
    },
  }

  return {
    mode: 'memory',
    read: (_stores, fn) => fn(api),
    write: (_stores, fn) => fn(api),
  }
}

// ---------------------------------------------------------------------------
// Backend selection
// ---------------------------------------------------------------------------

let backendPromise: Promise<StorageBackend> | null = null
let memoryBackend: StorageBackend | null = null

async function createBackend(): Promise<StorageBackend> {
  if (typeof indexedDB === 'undefined') {
    memoryBackend ??= createMemoryBackend()
    setHealth({ mode: 'memory' })
    return memoryBackend
  }
  try {
    const db = await openDatabase()
    setHealth({ mode: 'indexeddb' })
    return createIdbBackend(db)
  } catch (error) {
    console.warn('[timely] IndexedDB unavailable, using in-memory storage', error)
    memoryBackend ??= createMemoryBackend()
    setHealth({ mode: 'memory' })
    return memoryBackend
  }
}

export function getBackend(): Promise<StorageBackend> {
  if (!backendPromise) backendPromise = createBackend()
  return backendPromise
}

function isClosedConnection(error: unknown): boolean {
  return error instanceof DOMException && (error.name === 'InvalidStateError' || error.name === 'TransactionInactiveError')
}

export async function readTx<R>(stores: StoreName[], fn: (tx: Tx) => Promise<R>): Promise<R> {
  try {
    return await (await getBackend()).read(stores, fn)
  } catch (error) {
    if (!isClosedConnection(error)) throw error
    backendPromise = null
    return (await getBackend()).read(stores, fn)
  }
}

export async function writeTx<R>(stores: StoreName[], fn: (tx: Tx) => Promise<R>): Promise<R> {
  try {
    return await (await getBackend()).write(stores, fn)
  } catch (error) {
    if (!isClosedConnection(error)) throw error
    backendPromise = null
    return (await getBackend()).write(stores, fn)
  }
}

/** Test helper: forget the open connection so the next call reopens it. */
export function resetBackendForTests() {
  backendPromise = null
  memoryBackend = null
  health = { mode: 'pending', blocked: false, outdated: false }
}
