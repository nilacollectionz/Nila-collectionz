import { COLLECTION_CATEGORIES } from '../src/collection-categories.js'
import { POLICY_DEFINITIONS } from '../src/policy-content.js'
import type { PolicySupportSettings } from '../src/policy-content.js'
import {
 absolutePublicImage,
 escapeHtml,
 plainText,
 primarySeoImage,
 productSeoMetadata,
 SEO_ORIGIN,
 truncateDescription,
 type SeoDocument,
 type SeoProduct,
} from './seo.js'

const brandImage = `${SEO_ORIGIN}/nila-collectionz-brand.png`
const homeImage = `${SEO_ORIGIN}/front-main-image.png`
const socialLinks = [
 'https://www.instagram.com/nilacollectionz/',
]

export function getSeoProductCategory(product: SeoProduct) {
 if (product.category && COLLECTION_CATEGORIES.some(category => category.id === product.category)) return product.category
 const text = `${product.name} ${product.slug} ${product.fabricDetails || ''}`.toLowerCase()
 if (/\b(kachi|kacchi)\b/.test(text)) return 'kachi-cotton'
 if (/\b(mul|mull)\b/.test(text)) return 'mul-cotton'
 if (/\b(sungadi|sungudi)\b/.test(text)) return 'sungadi-cotton'
 if (/\b(khadi|khaddar)\b/.test(text)) return 'khadi-cotton'
 if (/\btissue\b/.test(text)) return 'tissue'
 return product.category
}

function organizationSchema(support: PolicySupportSettings) {
 return {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: support.storeName || 'Nila Collectionz',
  url: SEO_ORIGIN,
  logo: brandImage,
  sameAs: socialLinks,
  ...(support.supportPhone || support.contactEmail ? {
   contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer support',
    ...(support.supportPhone ? { telephone: support.supportPhone } : {}),
    ...(support.contactEmail ? { email: support.contactEmail } : {}),
   },
  } : {}),
 }
}

function breadcrumbSchema(items: Array<{ name: string; url: string }>) {
 return {
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map((item, index) => ({
   '@type': 'ListItem',
   position: index + 1,
   name: item.name,
   item: item.url,
  })),
 }
}

function productPath(product: SeoProduct) {
 return `/products/${encodeURIComponent(product.slug)}`
}

function imageTag(product: SeoProduct, image: string | undefined, eager = false) {
 if (!image) return ''
 const alt = [product.name, product.fabricDetails, product.color].filter(Boolean).join(' - ')
 return `<img src="${escapeHtml(image)}" alt="${escapeHtml(alt)}" width="640" height="800" decoding="async"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}>`
}

function productCard(product: SeoProduct) {
 const image = absolutePublicImage(primarySeoImage(product))
 return `<article class="product-card"><a class="product-image" href="${escapeHtml(productPath(product))}">${imageTag(product, image)}</a><div class="product-info"><h3><a href="${escapeHtml(productPath(product))}">${escapeHtml(product.name)}</a></h3><p class="price">₹${Math.round(Number(product.price)).toLocaleString('en-IN')}</p><a href="${escapeHtml(productPath(product))}">View saree details</a></div></article>`
}

function commonFallback(content: string, support: PolicySupportSettings) {
 const phoneHref = support.supportPhone.replace(/[^\d+]/g, '')
 const whatsapp = support.whatsappNumber.replace(/\D/g, '')
 return `<header class="header"><div class="header-inner"><a class="brand" href="/" aria-label="Nila Collectionz home"><img class="brand-full-logo" src="/nila-collectionz-brand.png" alt="Nila Collectionz"></a><nav class="nav" aria-label="Main navigation"><a href="/">Home</a><a href="/collections">All Collections</a><a href="/about">About</a><a href="/contact">Contact Us</a></nav><div class="header-actions"><a class="cart-link" href="/cart" aria-label="Cart">Cart</a></div></div></header>${content}<footer class="site-footer"><div class="footer-branding"><img src="/nila-collectionz-brand.png" alt="Nila Collectionz"><p>The Grace of Cotton, The Beauty of Tradition.</p></div><div class="footer-content"><section class="footer-section footer-explore"><h3>Quick Links</h3><a href="/collections">All Collections</a><a href="/about">Our Story</a></section><section class="footer-section footer-support"><h3>Customer Support</h3><a href="/contact">Contact Us</a>${support.supportPhone ? `<a href="tel:${escapeHtml(phoneHref)}">${escapeHtml(support.supportPhone)}</a>` : ''}${support.contactEmail ? `<a href="mailto:${escapeHtml(support.contactEmail)}">${escapeHtml(support.contactEmail)}</a>` : ''}${whatsapp ? `<a href="https://wa.me/${escapeHtml(whatsapp)}">WhatsApp Support</a>` : ''}</section><section class="footer-section footer-policies"><h3>Customer Policies</h3>${POLICY_DEFINITIONS.map(policy => `<a href="/${policy.id}">${escapeHtml(policy.title)}</a>`).join('')}</section></div></footer>`
}

function policyHtml(content: string) {
 const output: string[] = []
 let paragraph: string[] = []
 let list: string[] = []
 const flushParagraph = () => {
  if (paragraph.length) output.push(`<p>${escapeHtml(paragraph.join(' '))}</p>`)
  paragraph = []
 }
 const flushList = () => {
  if (list.length) output.push(`<ul>${list.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`)
  list = []
 }
 for (const line of content.split(/\r?\n/)) {
  if (line.startsWith('## ')) {
   flushParagraph()
   flushList()
   output.push(`<h2>${escapeHtml(line.slice(3))}</h2>`)
  } else if (line.startsWith('- ')) {
   flushParagraph()
   list.push(line.slice(2))
  } else if (!line.trim()) {
   flushParagraph()
   flushList()
  } else {
   flushList()
   paragraph.push(line.trim())
  }
 }
 flushParagraph()
 flushList()
 return output.join('')
}

export type PublicSeoResult = { page: SeoDocument; status: number }

export function createPublicSeoPage(
 url: URL,
 products: SeoProduct[],
 support: PolicySupportSettings,
): PublicSeoResult | null {
 const { pathname, searchParams } = url
 const activeProducts = products.filter(product => Boolean(product.isActive !== false && product.name && product.slug))
 const structuredData: unknown[] = [organizationSchema(support)]
 let title: string
 let description: string
 let canonicalPath = pathname
 let robots = 'index,follow'
 let pageType: 'website' | 'product' = 'website'
 let socialImage = pathname === '/' || pathname === '/about' || pathname === '/contact' ? homeImage : brandImage
 let fallback: string
 let status = 200
 const queryKeys = Array.from(searchParams.keys())
 const hasOnlyCategoryQuery = queryKeys.every(key => key === 'category') && searchParams.getAll('category').length <= 1

 if (pathname === '/') {
  title = 'Nila Collectionz | Shop Beautiful Sarees Online'
  description = 'Discover traditional cotton sarees and curated collections at Nila Collectionz. Explore published designs and shop online.'
  structuredData.push({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'Nila Collectionz', url: SEO_ORIGIN })
  fallback = `<main class="hero"><div class="hero-image"><img src="/front-main-image.png" alt="Traditional cotton sarees in an elegant festive setting" fetchpriority="high" decoding="async"><div class="hero-shade"></div></div><div class="hero-inner"><div class="hero-copy"><p class="hero-kicker">Celebration of cotton</p><h1>Where Tradition <em>Meets Elegance.</em></h1><p>Discover thoughtfully selected cotton sarees that bring together timeless tradition and everyday comfort.</p><a class="button" href="/collections">Explore Collections</a></div></div></main><section><h2>Explore Nila Collectionz</h2><p>Timeless textiles, thoughtful craftsmanship and contemporary Indian style.</p><nav aria-label="Saree collections">${COLLECTION_CATEGORIES.map(category => `<a href="/collections?category=${encodeURIComponent(category.id)}">${escapeHtml(category.title)}</a>`).join(' ')}</nav></section><section><h2>New Arrivals</h2><div class="product-grid">${[...activeProducts].sort((a, b) => Date.parse(String(b.createdAt || '')) - Date.parse(String(a.createdAt || ''))).slice(0, 6).map(productCard).join('')}</div></section>`
 } else if (pathname === '/collections') {
  const requestedCategory = searchParams.get('category') || ''
  const category = COLLECTION_CATEGORIES.find(item => item.id === requestedCategory)
  const categoryProducts = requestedCategory
   ? activeProducts.filter(product => getSeoProductCategory(product) === requestedCategory)
   : activeProducts
  const search = (searchParams.get('search') || '').trim().toLowerCase()
  const visibleProducts = search
   ? categoryProducts.filter(product => `${product.name} ${product.sku || ''} ${product.description || ''} ${product.fabricDetails || ''}`.toLowerCase().includes(search))
   : categoryProducts
  const categoryTitle = category?.title || ''
  title = categoryTitle ? `${categoryTitle} Sarees | Nila Collectionz` : 'Saree Collections | Nila Collectionz'
  description = categoryTitle
   ? `Explore published ${categoryTitle.toLowerCase()} sarees at Nila Collectionz. Browse current designs, product details and availability.`
   : 'Browse the published saree collections at Nila Collectionz, including cotton and wedding selections. View product details and availability.'
  canonicalPath = categoryTitle ? `/collections?category=${encodeURIComponent(category!.id)}` : '/collections'
  if (categoryTitle) {
   structuredData.push(breadcrumbSchema([
    { name: 'Home', url: `${SEO_ORIGIN}/` },
    { name: 'Collections', url: `${SEO_ORIGIN}/collections` },
    { name: categoryTitle, url: `${SEO_ORIGIN}${canonicalPath}` },
   ]))
  }
  if (!hasOnlyCategoryQuery || (requestedCategory && (!category || !categoryProducts.length))) robots = 'noindex,follow'
  fallback = `<main class="page collections-page"><div class="page-title"><p class="eyebrow">Threads of Tradition</p><h1>${escapeHtml(categoryTitle || 'All Collections')}</h1></div><div class="product-grid">${visibleProducts.map(productCard).join('')}</div>${visibleProducts.length ? '' : '<p>No published sarees are available in this collection right now.</p>'}</main>`
 } else if (pathname.startsWith('/products/')) {
  let slug = ''
  try {
   slug = decodeURIComponent(pathname.slice('/products/'.length))
  } catch {
   slug = ''
  }
  const product = activeProducts.find(item => item.slug === slug)
  pageType = 'product'
  if (!product || !slug || slug.includes('/')) {
   title = 'Saree Not Found | Nila Collectionz'
   description = 'This saree is not available at Nila Collectionz.'
   robots = 'noindex,nofollow'
   status = 404
   fallback = '<main class="page"><h1>Saree not found</h1><p>This product may be unavailable or unpublished.</p><a href="/collections">Explore current collections</a></main>'
  } else {
   const productMetadata = productSeoMetadata(product)
   title = productMetadata.title
   const productDescription = plainText(product.description)
   description = productMetadata.description
   canonicalPath = productPath(product)
   const primaryImage = absolutePublicImage(primarySeoImage(product))
   socialImage = primaryImage || brandImage
   const productCategory = getSeoProductCategory(product)
   const categoryInfo = COLLECTION_CATEGORIES.find(item => item.id === productCategory)
   const offers = {
    '@type': 'Offer',
    url: `${SEO_ORIGIN}${canonicalPath}`,
    priceCurrency: 'INR',
    price: Math.round(Number(product.price)).toFixed(2),
    availability: Number(product.stockQuantity) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
    ...(product.condition && ['new', 'used', 'refurbished'].includes(product.condition.toLowerCase())
     ? { itemCondition: `https://schema.org/${product.condition[0].toUpperCase()}${product.condition.slice(1).toLowerCase()}Condition` }
     : {}),
   }
   structuredData.push({
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: productDescription || product.name,
    ...(product.sku ? { sku: product.sku } : {}),
    ...(primaryImage ? { image: [...(product.images || [])].sort((left, right) => Number(left.position || 0) - Number(right.position || 0)).map(item => absolutePublicImage(item)).filter(Boolean) } : {}),
    brand: { '@type': 'Brand', name: 'Nila Collectionz' },
    ...(categoryInfo || product.category ? { category: categoryInfo?.title || product.category } : {}),
    ...(product.color ? { color: product.color } : {}),
    ...(product.fabricDetails ? { material: product.fabricDetails } : {}),
    url: `${SEO_ORIGIN}${canonicalPath}`,
    offers,
   })
   structuredData.push(breadcrumbSchema([
    { name: 'Home', url: `${SEO_ORIGIN}/` },
    { name: 'Collections', url: `${SEO_ORIGIN}/collections` },
    ...(categoryInfo ? [{ name: categoryInfo.title, url: `${SEO_ORIGIN}/collections?category=${encodeURIComponent(categoryInfo.id)}` }] : []),
    { name: product.name, url: `${SEO_ORIGIN}${canonicalPath}` },
   ]))
   fallback = `<main class="product-page"><nav class="product-breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">&gt;</span><a href="/collections">Collections</a>${categoryInfo ? `<span aria-hidden="true">&gt;</span><a href="/collections?category=${encodeURIComponent(categoryInfo.id)}">${escapeHtml(categoryInfo.title)}</a>` : ''}<span aria-hidden="true">&gt;</span><span aria-current="page">${escapeHtml(product.name)}</span></nav><div class="gallery"><div class="main-image">${imageTag(product, primaryImage, true)}</div></div><article class="product-detail">${categoryInfo ? `<p class="product-eyebrow">${escapeHtml(categoryInfo.title)}</p>` : ''}<h1>${escapeHtml(product.name)}</h1>${product.sku ? `<p class="sku">SKU: ${escapeHtml(product.sku)}</p>` : ''}<p class="detail-price"><strong>₹${Math.round(Number(product.price)).toLocaleString('en-IN')}</strong></p><p class="stock-text">${Number(product.stockQuantity) > 0 ? 'Available' : 'Out of Stock'}</p>${productDescription ? `<p>${escapeHtml(productDescription)}</p>` : ''}<div class="product-specifications">${product.fabricDetails ? `<dl><dt>Fabric</dt><dd>${escapeHtml(product.fabricDetails)}</dd></dl>` : ''}${product.color ? `<dl><dt>Colour</dt><dd>${escapeHtml(product.color)}</dd></dl>` : ''}</div><a class="button" href="/collections">Browse Collections</a></article></main>`
  }
 } else if (pathname === '/about') {
  title = 'About Nila Collectionz | Our Story'
  description = 'Learn about Nila Collectionz and our selection of elegant, comfortable sarees rooted in Indian tradition.'
  fallback = '<main class="about-page"><section class="about-editorial"><div class="about-editorial-inner"><h1>About Nila</h1><p>We celebrate the grace of cotton through sarees that feel elegant, comfortable and deeply rooted in Indian tradition.</p><section><h2>Thoughtfully Curated</h2><p>Selected for weave, comfort, finish and timeless everyday beauty.</p><h2>Rooted in Tradition</h2><p>Honouring the artistry and heritage that make Indian cotton sarees enduring.</p><h2>Made for Every Day</h2><p>Beautiful pieces designed to feel effortless, wearable and distinctly yours.</p></section></div></section></main>'
 } else if (pathname === '/contact') {
  title = 'Contact Nila Collectionz | Customer Support'
  description = 'Contact Nila Collectionz for product guidance, order support and boutique directions.'
  fallback = `<main class="contact-page"><section class="contact-boutique"><div class="contact-hero"><h1>Get in Touch</h1><p>We would love to hear from you.</p></div><div class="contact-layout"><article><h2>Visit Our Boutique</h2><address>${escapeHtml(support.address)}</address>${support.supportMapUrl ? `<a href="${escapeHtml(support.supportMapUrl)}">Get Directions</a>` : ''}</article><section aria-label="Contact options">${support.supportPhone ? `<p>Call Us: <a href="tel:${escapeHtml(support.supportPhone)}">${escapeHtml(support.supportPhone)}</a></p>` : ''}${support.contactEmail ? `<p>Email Us: <a href="mailto:${escapeHtml(support.contactEmail)}">${escapeHtml(support.contactEmail)}</a></p>` : ''}${support.whatsappNumber ? `<p><a href="https://wa.me/${escapeHtml(support.whatsappNumber.replace(/\D/g, ''))}">WhatsApp Support</a></p>` : ''}</section></div></section></main>`
 } else {
  const policy = POLICY_DEFINITIONS.find(item => `/${item.id}` === pathname)
  if (!policy) return null
  title = `${policy.title} | Nila Collectionz`
  description = `${policy.title} for Nila Collectionz customers. Read current information about orders, delivery, refunds and privacy.`
  fallback = `<main class="policy-page"><header class="policy-header"><h1>${escapeHtml(policy.title)}</h1></header><article class="policy-article">${policyHtml(policy.content)}</article></main>`
 }

 const canonical = `${SEO_ORIGIN}${canonicalPath}`
 if (url.origin !== SEO_ORIGIN) robots = 'noindex,nofollow'
 if (pathname !== '/collections' && searchParams.size > 0) robots = 'noindex,follow'
 if (pathname === '/collections' && !hasOnlyCategoryQuery) robots = 'noindex,follow'
 const page: SeoDocument = {
  title: truncateDescription(title, 60),
  description: truncateDescription(description),
  canonical,
  robots,
  image: socialImage,
  type: pageType,
  structuredData,
  fallbackHtml: commonFallback(fallback, support),
 }
 return { page, status }
}

export function sitemapCategoryPaths(products: SeoProduct[]) {
 const activeProducts = products.filter(product => product.isActive !== false)
 return COLLECTION_CATEGORIES
  .filter(category => activeProducts.some(product => getSeoProductCategory(product) === category.id))
  .map(category => `/collections?category=${encodeURIComponent(category.id)}`)
}

export function sitemapLastModified(product: SeoProduct) {
 for (const value of [product.updatedAt, product.createdAt]) {
  if (!value) continue
  const date = new Date(value)
  if (Number.isFinite(date.getTime())) return date.toISOString()
 }
 return undefined
}

export function productSitemapEntries(products: SeoProduct[]) {
 const seen = new Set<string>()
 return products.filter(product => product.isActive !== false && product.slug)
  .flatMap(product => {
   const url = `${SEO_ORIGIN}${productPath(product)}`
   if (seen.has(url)) return []
   seen.add(url)
   const lastModified = sitemapLastModified(product)
   return {
    url,
    ...(lastModified ? { lastModified } : {}),
   }
  })
}
