export const SEO_ORIGIN = 'https://nilacollectionz.in'

export type SeoImage = {
 url?: string
 key?: string
 alt?: string
 isMain?: boolean
 position?: number
}

export type SeoProduct = {
 _id?: string
 name: string
 slug: string
 isActive?: boolean
 sku?: string
 weightGrams?: number
 description?: string
 price: number
 stockQuantity?: number
 originalPrice?: number
 category?: string
 color?: string
 fabricDetails?: string
 condition?: string
 createdAt?: string
 updatedAt?: string
 images?: SeoImage[]
}

export type SeoDocument = {
 title: string
 description: string
 canonical: string
 robots: string
 image: string
 type?: 'website' | 'product'
 structuredData: unknown[]
 fallbackHtml: string
}

export function escapeHtml(value: unknown) {
 return String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;')
}

export function escapeXml(value: unknown) {
 return String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;')
}

export function plainText(value: unknown) {
 return String(value ?? '')
  .replace(/<[^>]*>/g, ' ')
  .replace(/[*_`#>()]/g, ' ')
  .replace(/\[/g, ' ')
  .replace(/]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim()
}

export function truncateDescription(value: string, maximum = 160) {
 const normalized = value.replace(/\s+/g, ' ').trim()
 if (normalized.length <= maximum) return normalized
 const prefix = normalized.slice(0, maximum - 1)
 const boundary = prefix.lastIndexOf(' ')
 return `${prefix.slice(0, boundary > maximum * 0.6 ? boundary : prefix.length).trim()}…`
}

export function productSeoMetadata(product: Pick<SeoProduct, 'name' | 'slug' | 'sku' | 'description'>) {
 const identifier = product.sku?.trim() || product.slug
 const titleSuffix = ` | ${identifier} | Nila Collectionz`
 const title = `${truncateDescription(product.name, Math.max(1, 60 - titleSuffix.length))}${titleSuffix}`
 const description = truncateDescription(`Shop ${product.name} (SKU ${identifier}) at Nila Collectionz. ${plainText(product.description) || 'View product details and current availability.'}`)
 return { title, description }
}

export function absolutePublicImage(image: SeoImage | string | undefined, origin = SEO_ORIGIN): string | undefined {
 if (!image) return undefined
 const source = typeof image === 'string' ? image : image.url
 const key = typeof image === 'string' ? '' : image.key
 if (key) return `${SEO_ORIGIN}/api/images/${key.split('/').map(encodeURIComponent).join('/')}`
 if (!source) return undefined
 try {
  const resolved = new URL(source, origin)
  return resolved.protocol === 'https:' ? resolved.toString() : undefined
 } catch {
  return undefined
 }
}

export function primarySeoImage(product: SeoProduct) {
 return [...(product.images || [])].sort((left, right) => Number(left.position || 0) - Number(right.position || 0))[0]
}

export function renderSeoHead(page: SeoDocument) {
 const type = page.type || 'website'
 const structuredData = page.structuredData.map(value =>
  `<script type="application/ld+json" data-nila-seo-jsonld>${JSON.stringify(value).replace(/</g, '\\u003c')}</script>`,
 ).join('')
 const entries: Array<[string, string, string]> = [
  ['name', 'description', page.description],
  ['name', 'robots', page.robots],
  ['property', 'og:type', type],
  ['property', 'og:site_name', 'Nila Collectionz'],
  ['property', 'og:title', page.title],
  ['property', 'og:description', page.description],
  ['property', 'og:url', page.canonical],
  ['property', 'og:image', page.image],
  ['property', 'og:image:alt', page.title],
  ['name', 'twitter:card', 'summary_large_image'],
  ['name', 'twitter:title', page.title],
  ['name', 'twitter:description', page.description],
  ['name', 'twitter:image', page.image],
 ]
 return `<title>${escapeHtml(page.title)}</title><link rel="canonical" href="${escapeHtml(page.canonical)}">${entries.map(([key, name, content]) => `<meta ${key}="${escapeHtml(name)}" content="${escapeHtml(content)}">`).join('')}${structuredData}`
}

export function renderSeoDocument(template: string, page: SeoDocument) {
 let html = template.replace(/<html\b[^>]*>/i, '<html lang="en-IN">')
 html = html.replace(/<title>[\s\S]*?<\/title>/i, '')
 html = html.replace(/<meta\s+name=["'](?:description|robots|twitter:[^"']+)["'][^>]*>/gi, '')
 html = html.replace(/<meta\s+property=["']og:[^"']+["'][^>]*>/gi, '')
 html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/gi, '')
 html = html.replace('<!-- NILA_SEO_HEAD -->', renderSeoHead(page))
 const rootMarkup = `<div id="root">${page.fallbackHtml}</div>`
 if (/<div\s+id=["']root["']\s*><\/div>/i.test(html)) {
  html = html.replace(/<div\s+id=["']root["']\s*><\/div>/i, rootMarkup)
 } else {
  html = html.replace(/<div\s+id=["']root["'][^>]*>[\s\S]*?<\/div>/i, rootMarkup)
 }
 return html
}

export type SitemapEntry = { url: string; lastModified?: string }

export function renderSitemap(entries: SitemapEntry[]) {
 const urls = entries.map(({ url, lastModified }) =>
  `<url><loc>${escapeXml(url)}</loc>${lastModified ? `<lastmod>${escapeXml(lastModified)}</lastmod>` : ''}</url>`,
 ).join('')
 return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`
}

export function renderSitemapIndex(urls: string[]) {
 return `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(url => `<sitemap><loc>${escapeXml(url)}</loc></sitemap>`).join('')}</sitemapindex>`
}

export function renderMerchantFeed(products: SeoProduct[]) {
 const items = products.map(product => {
  const image = absolutePublicImage(primarySeoImage(product))
  const id = product._id?.trim() || product.sku?.trim()
  const price = Number(product.price)
  const shippingWeightGrams = Number(product.weightGrams)
  if (!id || !product.name?.trim() || !Number.isFinite(price) || price < 0) return ''
  const fields: Array<[string, string | undefined]> = [
   ['g:id', id],
   ['g:title', product.name.trim()],
   ['g:description', plainText(product.description) || product.name.trim()],
   ['g:link', `${SEO_ORIGIN}/products/${encodeURIComponent(product.slug)}`],
   ['g:image_link', image],
   ['g:availability', Number(product.stockQuantity) > 0 ? 'in_stock' : 'out_of_stock'],
   ['g:shipping_weight', Number.isSafeInteger(shippingWeightGrams) && shippingWeightGrams > 0 ? `${shippingWeightGrams} g` : undefined],
   ['g:price', `${Math.round(price).toFixed(2)} INR`],
   ['g:brand', 'Nila Collectionz'],
   ['g:condition', ['new', 'used', 'refurbished'].includes(String(product.condition).toLowerCase()) ? String(product.condition).toLowerCase() : undefined],
   ['g:product_type', product.category],
   ['g:color', product.color],
   ['g:material', product.fabricDetails],
  ]
  return `<item>${fields.filter(([, value]) => value).map(([name, value]) => `<${name}>${escapeXml(value)}</${name}>`).join('')}</item>`
 }).join('')
 return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>Nila Collectionz Products</title><link>${SEO_ORIGIN}</link><description>Published product catalogue</description>${items}</channel></rss>`
}
