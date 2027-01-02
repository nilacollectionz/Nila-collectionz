export const COLLECTION_CATEGORIES = [
  { id: 'kachi-cotton', title: 'KACHI COTTON' },
  { id: 'mul-cotton', title: 'MUL COTTON' },
  { id: 'sungadi-cotton', title: 'SUNGADI COTTON' },
  { id: 'khadi-cotton', title: 'KHADI COTTON' },
  { id: 'tissue', title: 'TISSUE' },
  { id: 'wedding-collections', title: 'WEDDING COLLECTIONS' },
] as const

export type CollectionCategory = typeof COLLECTION_CATEGORIES[number]['id']

export type CategoryImage = {
  id: string
  title?: string
  image: string
  imageKey?: string
}

type ProductCategoryFields = { category?: unknown }

export function getProductCategoryId(product: ProductCategoryFields): string | null {
  if (typeof product.category !== 'string') return null
  const categoryId = product.category.trim()
  return categoryId || null
}

export function productMatchesCategory(product: ProductCategoryFields, category: { id: string }): boolean {
  const productCategoryId = getProductCategoryId(product)
  return productCategoryId !== null && productCategoryId.toLowerCase() === category.id.trim().toLowerCase()
}

export function normalizeCategoryImages(value: unknown): CategoryImage[] {
  const configured = Array.isArray(value)
  const entries = configured
    ? value.filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null)
    : []

  const known = new Map<string, string>(COLLECTION_CATEGORIES.map(category => [category.id, category.title]))
  const seen = new Set<string>()
  const ordered: CategoryImage[] = []
  for (const entry of entries) {
    const id = typeof entry.id === 'string' ? entry.id : ''
    if (!id || seen.has(id)) continue
    seen.add(id)
    ordered.push({
      id,
      title: typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : known.get(id),
      image: typeof entry.image === 'string' ? entry.image : '',
      ...(typeof entry.imageKey === 'string' ? { imageKey: entry.imageKey } : {}),
    })
  }
  if (!configured) {
    for (const category of COLLECTION_CATEGORIES) {
      if (seen.has(category.id)) continue
      ordered.push({
        id: category.id,
        title: category.title,
        image: category.id === 'wedding-collections' ? '/front-main-image.png' : '',
      })
    }
  }
  return ordered
}
