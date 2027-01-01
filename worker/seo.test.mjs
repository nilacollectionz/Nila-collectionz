import test from 'node:test'
import assert from 'node:assert/strict'
import {
 absolutePublicImage,
 productSeoMetadata,
 renderMerchantFeed,
 renderSeoDocument,
 renderSitemap,
 renderSitemapIndex,
} from './seo.ts'

test('duplicate product names and descriptions get distinct metadata from their real SKU', () => {
 const products = ['NCS17', 'NCS18'].map(sku => ({
  name: 'Deep Purple Pure Madurai Sungadi Saree',
  slug: `sungadi-${sku.toLowerCase()}`,
  sku,
  description: 'The same published product description.',
 }))
 const pages = products.map(product => productSeoMetadata(product))

 assert.notEqual(pages[0].title, pages[1].title)
 assert.notEqual(pages[0].description, pages[1].description)
 assert.match(pages[0].title, /NCS17/)
 assert.match(pages[1].title, /NCS18/)
 assert.match(pages[0].description, /SKU NCS17/)
 assert.match(pages[1].description, /SKU NCS18/)
 assert.ok(pages.every(page => page.title.length <= 60))
 assert.ok(pages.every(page => page.description.length <= 160))
})

test('public HTML replaces the noindex shell metadata and includes crawlable route content', () => {
 const template = '<!doctype html><html lang="en"><head><title>Starter</title><meta name="description" content="Starter"><meta name="robots" content="noindex,nofollow"><!-- NILA_SEO_HEAD --></head><body><div id="root"><!-- NILA_SEO_CONTENT --></div></body></html>'
 const html = renderSeoDocument(template, {
  title: 'Kachi Cotton Saree | Nila Collectionz',
  description: 'Shop a published Kachi cotton saree at Nila Collectionz.',
  canonical: 'https://nilacollectionz.in/products/kachi-saree',
  robots: 'index,follow',
  image: 'https://nilacollectionz.in/api/images/products/kachi.webp',
  type: 'product',
  structuredData: [{ '@type': 'Product', name: 'Kachi <Saree>' }],
  fallbackHtml: '<main><h1>Kachi Cotton Saree</h1><p>Actual product description.</p></main>',
 })

 assert.match(html, /<html lang="en-IN">/)
 assert.match(html, /<title>Kachi Cotton Saree \| Nila Collectionz<\/title>/)
 assert.match(html, /name="robots" content="index,follow"/)
 assert.doesNotMatch(html, /content="noindex,nofollow"/)
 assert.match(html, /rel="canonical" href="https:\/\/nilacollectionz\.in\/products\/kachi-saree"/)
 assert.match(html, /<h1>Kachi Cotton Saree<\/h1>/)
 assert.match(html, /\\u003cSaree>/)
})

test('sitemaps escape URLs and include valid modification timestamps', () => {
 const xml = renderSitemap([{
  url: 'https://nilacollectionz.in/collections?category=kachi-cotton&source=feed',
  lastModified: '2026-12-30T00:00:00.000Z',
 }])
 assert.match(xml, /<loc>https:\/\/nilacollectionz\.in\/collections\?category=kachi-cotton&amp;source=feed<\/loc>/)
 assert.match(xml, /<lastmod>2026-12-30T00:00:00\.000Z<\/lastmod>/)

 const index = renderSitemapIndex(['https://nilacollectionz.in/sitemap-products-1.xml'])
 assert.match(index, /<sitemapindex/)
 assert.match(index, /sitemap-products-1\.xml/)
})

test('merchant feed reflects published product price and stock without invented identifiers or reviews', () => {
 const xml = renderMerchantFeed([{
  _id: 'product-id',
  name: 'Kachi Cotton Saree',
  slug: 'kachi-cotton-saree',
  sku: 'NC-100',
  description: 'A cotton saree.',
  price: 1999.5,
  stockQuantity: 0,
  weightGrams: 500,
  category: 'kachi-cotton',
  fabricDetails: 'Cotton',
  images: [{ key: 'products/kachi.webp', isMain: true }],
 }])

 assert.match(xml, /<g:id>product-id<\/g:id>/)
 assert.match(xml, /<g:price>2000\.00 INR<\/g:price>/)
 assert.match(xml, /<g:availability>out_of_stock<\/g:availability>/)
 assert.match(xml, /<g:shipping_weight>500 g<\/g:shipping_weight>/)
 assert.match(xml, /<g:image_link>https:\/\/nilacollectionz\.in\/api\/images\/products\/kachi\.webp<\/g:image_link>/)
 assert.doesNotMatch(xml, /<g:(?:gtin|mpn|condition|rating)/)
})

test('merchant feed omits missing and invalid shipping weights without inventing values', () => {
 const xml = renderMerchantFeed([undefined, 0, 0.5, -250].map((weightGrams, index) => ({
  _id: `product-${index}`,
  name: `Saree ${index}`,
  slug: `saree-${index}`,
  price: 1200,
  weightGrams,
 })))

 assert.doesNotMatch(xml, /<g:shipping_weight>/)
})

test('public image URLs are HTTPS and R2 keys use the canonical image route', () => {
 assert.equal(
  absolutePublicImage({ key: 'products/red saree.webp' }),
  'https://nilacollectionz.in/api/images/products/red%20saree.webp',
 )
 assert.equal(absolutePublicImage('http://images.example.test/photo.jpg'), undefined)
})
