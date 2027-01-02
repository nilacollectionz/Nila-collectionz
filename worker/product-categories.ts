import { normalizeCategoryImages } from '../src/collection-categories.ts'

export function configuredProductCategoryIds(settings: unknown): string[] {
  const categoryImages = typeof settings === 'object' && settings !== null
    ? (settings as Record<string, unknown>).categoryImages
    : undefined
  return normalizeCategoryImages(categoryImages).map(category => category.id)
}

export function isProductCategoryAllowed(category: string, configuredIds: string[], existingCategory?: unknown): boolean {
  return !category || configuredIds.includes(category) || category === existingCategory
}
