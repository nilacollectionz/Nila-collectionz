import test from 'node:test'
import assert from 'node:assert/strict'
import { configuredProductCategoryIds, isProductCategoryAllowed } from './product-categories.ts'

test('configured category IDs come from saved category settings', () => {
  assert.deepEqual(configuredProductCategoryIds({
    categoryImages: [
      { id: 'khadi-cotton-embroiery', title: 'Khadi Cotton Embroidery' },
      { id: 'new-category', title: 'New Category' },
      { title: 'Missing ID' },
      null,
    ],
  }), ['khadi-cotton-embroiery', 'new-category'])
})

test('default category IDs are used before category settings are saved', () => {
  assert.ok(configuredProductCategoryIds(undefined).includes('khadi-cotton'))
})

test('new configured categories and an existing unconfigured category remain assignable', () => {
  const configuredIds = ['khadi-cotton-embroiery']
  assert.equal(isProductCategoryAllowed('khadi-cotton-embroiery', configuredIds), true)
  assert.equal(isProductCategoryAllowed('legacy-category', configuredIds, 'legacy-category'), true)
  assert.equal(isProductCategoryAllowed('', configuredIds), true)
  assert.equal(isProductCategoryAllowed('unconfigured-category', configuredIds), false)
})
