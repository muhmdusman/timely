/**
 * Tags and the four time categories from the product brief:
 * productive, necessary, idle and wasted.
 *
 * Class names are spelled out in full so Tailwind can find them.
 */

export type CategoryId = 'productive' | 'necessary' | 'idle' | 'wasted' | 'uncategorized'

export interface CategoryMeta {
  id: CategoryId
  label: string
  description: string
  /** CSS colour value, used by SVG charts */
  color: string
  dot: string
  bar: string
  soft: string
  text: string
  ring: string
}

export const CATEGORY_ORDER: CategoryId[] = ['productive', 'necessary', 'idle', 'wasted', 'uncategorized']

export const CATEGORIES: Record<CategoryId, CategoryMeta> = {
  productive: {
    id: 'productive',
    label: 'Productive',
    description: 'Work, study and focused effort',
    color: 'var(--cat-productive)',
    dot: 'bg-cat-productive',
    bar: 'bg-cat-productive',
    soft: 'bg-cat-productive/12',
    text: 'text-cat-productive',
    ring: 'ring-cat-productive/40',
  },
  necessary: {
    id: 'necessary',
    label: 'Necessary',
    description: 'Sleep, meals, chores and commuting',
    color: 'var(--cat-necessary)',
    dot: 'bg-cat-necessary',
    bar: 'bg-cat-necessary',
    soft: 'bg-cat-necessary/12',
    text: 'text-cat-necessary',
    ring: 'ring-cat-necessary/40',
  },
  idle: {
    id: 'idle',
    label: 'Idle',
    description: 'Leisure, friends and downtime',
    color: 'var(--cat-idle)',
    dot: 'bg-cat-idle',
    bar: 'bg-cat-idle',
    soft: 'bg-cat-idle/14',
    text: 'text-cat-idle',
    ring: 'ring-cat-idle/45',
  },
  wasted: {
    id: 'wasted',
    label: 'Wasted',
    description: "Time you'd rather have back",
    color: 'var(--cat-wasted)',
    dot: 'bg-cat-wasted',
    bar: 'bg-cat-wasted',
    soft: 'bg-cat-wasted/12',
    text: 'text-cat-wasted',
    ring: 'ring-cat-wasted/40',
  },
  uncategorized: {
    id: 'uncategorized',
    label: 'Uncategorized',
    description: 'Tags without a category yet',
    color: 'var(--cat-uncategorized)',
    dot: 'bg-cat-uncategorized',
    bar: 'bg-cat-uncategorized',
    soft: 'bg-cat-uncategorized/14',
    text: 'text-muted-foreground',
    ring: 'ring-cat-uncategorized/40',
  },
}

export interface BuiltInTag {
  name: string
  category: CategoryId
}

export const BUILT_IN_TAGS: ReadonlyArray<BuiltInTag> = [
  { name: 'Work', category: 'productive' },
  { name: 'Study', category: 'productive' },
  { name: 'Sleep', category: 'necessary' },
  { name: 'Daily Task', category: 'necessary' },
  { name: 'With Friends', category: 'idle' },
  { name: 'Fun', category: 'idle' },
  { name: 'Phone Scrolling', category: 'wasted' },
]

export const TAG_MAX_LENGTH = 48

export function normalizeTag(tag: string): string {
  return tag.trim().replace(/\s+/g, ' ')
}

/** Case-insensitive identity of a tag. */
export function tagId(tag: string): string {
  return normalizeTag(tag).toLocaleLowerCase()
}

export function hasTag(tags: readonly string[], tag: string): boolean {
  const id = tagId(tag)
  return tags.some((item) => tagId(item) === id)
}

export function uniqueTags(tags: readonly string[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of tags) {
    const tag = normalizeTag(raw)
    const id = tag.toLocaleLowerCase()
    if (!tag || seen.has(id)) continue
    seen.add(id)
    result.push(tag)
  }
  return result
}

export function isBuiltInTag(tag: string): boolean {
  const id = tagId(tag)
  return BUILT_IN_TAGS.some((item) => tagId(item.name) === id)
}

export type CategoryOverrides = Record<string, CategoryId>

export function resolveCategory(tag: string, overrides: CategoryOverrides = {}): CategoryId {
  const id = tagId(tag)
  const override = overrides[id]
  if (override && override in CATEGORIES) return override
  const builtIn = BUILT_IN_TAGS.find((item) => tagId(item.name) === id)
  return builtIn?.category ?? 'uncategorized'
}

/** Category that covers most of an hour; ties go to the first tag. */
export function dominantCategory(tags: readonly string[], overrides: CategoryOverrides = {}): CategoryId {
  if (!tags.length) return 'uncategorized'
  const counts = new Map<CategoryId, number>()
  let best: CategoryId = resolveCategory(tags[0], overrides)
  let bestCount = 0
  for (const tag of tags) {
    const category = resolveCategory(tag, overrides)
    const next = (counts.get(category) ?? 0) + 1
    counts.set(category, next)
    if (next > bestCount) {
      best = category
      bestCount = next
    }
  }
  return best
}
