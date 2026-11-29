import type { DateKey } from '@/lib/date'
import { tagId } from '@/lib/tags'
import type { OutboxKind } from './types'

export const entryKey = (userId: string, date: DateKey, hour: number) => `${userId}|${date}|${hour}`

export const savedTagKey = (userId: string, tag: string) => `${userId}|${tagId(tag)}`

export const habitEntryKey = (userId: string, habitId: string, date: DateKey) => `${userId}|${habitId}|${date}`

export const outboxKey = (kind: OutboxKind, entityKey: string) => `${kind}|${entityKey}`

export const prefsKey = (userId: string) => `prefs|${userId}`

/** Generates an RFC 4122 v4 UUID, also outside secure contexts. */
export function uuid(): string {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') return cryptoApi.randomUUID()
  const bytes = new Uint8Array(16)
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes)
  } else {
    for (let i = 0; i < 16; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

let seqCounter = 0

/** Monotonic-ish ordering number: milliseconds plus a per-session counter. */
export function nextSeq(): number {
  seqCounter = (seqCounter + 1) % 1000
  return Date.now() * 1000 + seqCounter
}
