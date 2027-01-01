import { COLLECTION_CATEGORIES } from './collection-categories'
import { POLICY_DEFINITIONS } from './policy-content'

const canonicalOrigin = 'https://nilacollectionz.in'
const defaultImage = `${canonicalOrigin}/front-main-image.png`
const brandImage = `${canonicalOrigin}/nila-collectionz-brand.png`
const truncate = (value: string, maximum = 160) => {
 const normalized = value.replace(/\s+/g, ' ').trim()
 if (normalized.length <= maximum) return normalized
 const prefix = normalized.slice(0, maximum - 1)
 const boundary = prefix.lastIndexOf(' ')
 return `${prefix.slice(0, boundary > maximum * 0.6 ? boundary : prefix.length).trim()}…`
}

type SeoProduct = {
 name: string
 slug: string
 sku?: string
 description?: string
 price: number
 stockQuantity?: number
 category?: string
 color?: string
 fabricDetails?: string
 images?: Array<{ url?: string; alt?: string; isMain?: boolean; position?: number }>
}

type SeoSupport = {
 supportPhone?: string
 contactEmail?: string
}

const text = (value: unknown) => String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
const cap = (value: string) => value.replace(/[-_]+/g, ' ').replace(/\b\w/g, character => character.toUpperCase())
const absoluteUrl = (value: string) => {
 try {
  const url = new URL(value, canonicalOrigin)
  return url.protocol === 'https:' ? url.toString() : defaultImage
 } catch {
  return defaultImage
 }
}
const jsonSafe = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

function getProductCategory(product: SeoProduct) {
 if (product.category && COLLECTION_CATEGORIES.some(category => category.id === product.category)) return product.category
 const details = `${product.name} ${product.slug} ${product.fabricDetails || ''}`.toLowerCase()
 if (/\b(kachi|kacchi)\b/.test(details)) return 'kachi-cotton'
 if (/\b(mul|mull)\b/.test(details)) return 'mul-cotton'
 if (/\b(sungadi|sungudi)\b/.test(details)) return 'sungadi-cotton'
 if (/\b(khadi|khaddar)\b/.test(details)) return 'khadi-cotton'
 if (/\btissue\b/.test(details)) return 'tissue'
 return product.category
}

function setMeta(attribute: 'name' | 'property', key: string, value: string) {
 let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
 if (!element) {
  element = document.createElement('meta')
  element.setAttribute(attribute, key)
  document.head.append(element)
 }
 element.content = value
}

function setCanonical(href: string) {
 let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
 if (!element) {
  element = document.createElement('link')
  element.rel = 'canonical'
  document.head.append(element)
 }
 element.href = href
}

export function updateStorefrontSeo(
 pathname: string,
 search: string,
 products: SeoProduct[],
 support: SeoSupport,
 productsReady: boolean,
) {
 if (pathname.startsWith('/admin')) return
 if (pathname.startsWith('/products/') && !productsReady) return
 const query = new URLSearchParams(search)
 const activeProducts = products.filter(product => Boolean(product.name && product.slug))
 let requestedSlug = ''
 try {
  if (pathname.startsWith('/products/')) requestedSlug = decodeURIComponent(pathname.slice('/products/'.length))
 } catch {
  requestedSlug = ''
 }
 const product = pathname.startsWith('/products/') ? activeProducts.find(item => item.slug === requestedSlug) : undefined
 const requestedCategory = pathname === '/collections' ? query.get('category') || '' : ''
 const category = COLLECTION_CATEGORIES.find(item => item.id === requestedCategory)
 const categoryTitle = category?.title || (requestedCategory ? cap(requestedCategory) : '')
 const categoryProducts = requestedCategory
  ? activeProducts.filter(item => getProductCategory(item) === requestedCategory)
  : activeProducts
 let title = 'Nila Collectionz | Shop Beautiful Sarees Online'
 let description = 'Discover traditional cotton sarees and curated collections at Nila Collectionz. Explore published designs and shop online.'
 let canonicalPath = pathname
 let image = defaultImage
 let pageType: 'website' | 'product' = 'website'
 const structuredData: unknown[] = [{
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'Nila Collectionz',
  url: canonicalOrigin,
  logo: `${canonicalOrigin}/nila-collectionz-brand.png`,
  sameAs: [
   'https://www.instagram.com/nilacollectionz/',
  ],
  ...(support.supportPhone || support.contactEmail ? {
   contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer support',
    ...(support.supportPhone ? { telephone: support.supportPhone } : {}),
    ...(support.contactEmail ? { email: support.contactEmail } : {}),
   },
  } : {}),
 }]
 const breadcrumbs = (items: Array<{ name: string; path: string }>) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((item, index) => ({
   '@type': 'ListItem',
   position: index + 1,
   name: item.name,
   item: `${canonicalOrigin}${item.path}`,
  })),
 })

 if (pathname === '/') {
  structuredData.push({
   '@context': 'https://schema.org',
   '@type': 'WebSite',
   name: 'Nila Collectionz',
   url: canonicalOrigin,
  })
 } else if (pathname === '/collections') {
  title = categoryTitle
   ? `${categoryTitle} Sarees | Nila Collectionz`
   : 'Saree Collections | Nila Collectionz'
  description = categoryTitle
   ? `Explore published ${categoryTitle.toLowerCase()} sarees at Nila Collectionz. Browse current designs, product details and availability.`
   : 'Browse the published saree collections at Nila Collectionz, including cotton and wedding selections. View product details and availability.'
  canonicalPath = requestedCategory ? `/collections?category=${encodeURIComponent(requestedCategory)}` : '/collections'
  structuredData.push(breadcrumbs([
   { name: 'Home', path: '/' },
   { name: 'Collections', path: '/collections' },
   ...(categoryTitle ? [{ name: categoryTitle, path: canonicalPath }] : []),
  ]))
 } else if (pathname.startsWith('/products/')) {
  pageType = 'product'
  if (product) {
   title = `${truncate(product.name, 38)} | Nila Collectionz`
   const detail = text(product.description)
   description = truncate(detail || `View ${product.name} at Nila Collectionz.`)
   const orderedImages = [...(product.images || [])].sort((left, right) => Number(left.position || 0) - Number(right.position || 0))
   const mainImage = orderedImages[0]
   image = mainImage?.url ? absoluteUrl(mainImage.url) : brandImage
   const productCategory = getProductCategory(product)
   const categoryInfo = COLLECTION_CATEGORIES.find(item => item.id === productCategory)
   const productPath = `/products/${encodeURIComponent(product.slug)}`
   canonicalPath = productPath
   structuredData.push({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: detail || product.name,
    sku: product.sku || undefined,
    image: orderedImages.map(item => item.url ? absoluteUrl(item.url) : '').filter(Boolean),
    brand: { '@type': 'Brand', name: 'Nila Collectionz' },
    category: categoryInfo?.title || product.category || undefined,
    color: product.color || undefined,
    material: product.fabricDetails || undefined,
    url: `${canonicalOrigin}${productPath}`,
    offers: {
     '@type': 'Offer',
     url: `${canonicalOrigin}${productPath}`,
     priceCurrency: 'INR',
     price: Math.round(Number(product.price)).toFixed(2),
     availability: Number(product.stockQuantity) > 0
      ? 'https://schema.org/InStock'
      : 'https://schema.org/OutOfStock',
    },
   })
   structuredData.push(breadcrumbs([
    { name: 'Home', path: '/' },
    { name: 'Collections', path: '/collections' },
    ...(categoryInfo ? [{ name: categoryInfo.title, path: `/collections?category=${encodeURIComponent(categoryInfo.id)}` }] : []),
    { name: product.name, path: productPath },
   ]))
  } else if (productsReady) {
   title = 'Saree Not Found | Nila Collectionz'
   description = 'This saree is not available at Nila Collectionz.'
   image = brandImage
  }
 } else if (pathname === '/about') {
  title = 'About Nila Collectionz | Our Story'
  description = 'Learn about Nila Collectionz and our selection of elegant, comfortable sarees rooted in Indian tradition.'
 } else if (pathname === '/contact') {
  title = 'Contact Nila Collectionz | Customer Support'
  description = 'Contact Nila Collectionz for product guidance, order support and boutique directions.'
 } else {
  const policy = POLICY_DEFINITIONS.find(item => `/${item.id}` === pathname)
  if (policy) {
   title = `${policy.title} | Nila Collectionz`
   description = `${policy.title} for Nila Collectionz customers. Read current information about orders, delivery, refunds and privacy.`
  }
 }

 const queryKeys = Array.from(query.keys())
 const queryIsIndexable = queryKeys.every(key => key === 'category')
 const isPublicRoute = pathname === '/' || pathname === '/collections' ||
  pathname.startsWith('/products/') || pathname === '/about' || pathname === '/contact' ||
  POLICY_DEFINITIONS.some(item => pathname === `/${item.id}`)
 const productNotFound = pathname.startsWith('/products/') && productsReady && !product
 const indexable = isPublicRoute && queryIsIndexable && !productNotFound &&
  window.location.hostname === 'nilacollectionz.in' &&
  (pathname !== '/collections' || !requestedCategory || categoryProducts.length > 0)
 if (!isPublicRoute) structuredData.length = 0
 const canonical = `${canonicalOrigin}${canonicalPath}`
 const headTitle = truncate(title, 60)
 const metaDescription = truncate(description)
 document.documentElement.lang = 'en-IN'
 document.title = headTitle
 setMeta('name', 'description', metaDescription)
 setMeta('name', 'robots', indexable ? 'index,follow' : 'noindex,nofollow')
 setMeta('property', 'og:type', pageType)
 setMeta('property', 'og:site_name', 'Nila Collectionz')
 setMeta('property', 'og:title', headTitle)
 setMeta('property', 'og:description', metaDescription)
 setMeta('property', 'og:url', canonical)
 setMeta('property', 'og:image', image)
 setMeta('property', 'og:image:alt', product?.name || 'Nila Collectionz')
 setMeta('name', 'twitter:card', 'summary_large_image')
 setMeta('name', 'twitter:title', headTitle)
 setMeta('name', 'twitter:description', metaDescription)
 setMeta('name', 'twitter:image', image)
 setCanonical(canonical)
 document.head.querySelectorAll('script[data-nila-seo-jsonld]').forEach(script => script.remove())
 structuredData.forEach((value, index) => {
  const jsonLd = document.createElement('script')
  jsonLd.id = `nila-seo-jsonld-${index}`
  jsonLd.type = 'application/ld+json'
  jsonLd.dataset.nilaSeoJsonld = 'true'
  jsonLd.textContent = jsonSafe(value)
  document.head.append(jsonLd)
 })
}
