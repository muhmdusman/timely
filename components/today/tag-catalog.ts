'use client'

import { useMemo } from 'react'
import { useSavedTags } from '@/lib/offline/hooks'
import { usePreferences } from '@/lib/preferences'
import {
  BUILT_IN_TAGS,
  CATEGORY_ORDER,
  type CategoryId,
  resolveCategory,
  tagId,
} from '@/lib/tags'

export interface CatalogTag {
  id: string
  tag: string
  category: CategoryId
  builtIn: boolean
  saved: boolean
}

export interface TagCatalog {
  tags: CatalogTag[]
  byCategory: Record<CategoryId, CatalogTag[]>
  byId: Map<string, CatalogTag>
  categoryOf: (tag: string) => CategoryId
  loading: boolean
}

/** Built-in tags plus the user's saved tags, each with its resolved category. */
export function useTagCatalog(): TagCatalog {
  const { data: saved, loading } = useSavedTags()
  const { preferences } = usePreferences()
  const overrides = preferences.tagCategories

  return useMemo(() => {
    const byId = new Map<string, CatalogTag>()
    for (const item of BUILT_IN_TAGS) {
      const id = tagId(item.name)
      byId.set(id, { id, tag: item.name, category: resolveCategory(item.name, overrides), builtIn: true, saved: false })
    }
    for (const item of saved ?? []) {
      const id = tagId(item.tag)
      const existing = byId.get(id)
      if (existing) existing.saved = true
      else byId.set(id, { id, tag: item.tag, category: resolveCategory(item.tag, overrides), builtIn: false, saved: true })
    }
    const tags = Array.from(byId.values())
    const byCategory = Object.fromEntries(CATEGORY_ORDER.map((id) => [id, [] as CatalogTag[]])) as Record<
      CategoryId,
      CatalogTag[]
    >
    for (const tag of tags) byCategory[tag.category].push(tag)
    return {
      tags,
      byCategory,
      byId,
      categoryOf: (tag: string) => byId.get(tagId(tag))?.category ?? resolveCategory(tag, overrides),
      loading,
    }
  }, [saved, overrides, loading])
}
