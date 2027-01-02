import test from 'node:test'
import assert from 'node:assert/strict'
import { productMatchesCategory } from './collection-categories.ts'

const embroidery = { id: 'khadi-cotton-embroiery', title: 'Khadi Cotton Embroidery', image: '' }

test('configured category ID takes precedence for assigned products', () => {
  assert.equal(productMatchesCategory({ category: embroidery.id, name: 'Saree' }, embroidery), true)
  assert.equal(productMatchesCategory({ category: 'KHADI-COTTON', name: 'Saree' }, embroidery), false)
  assert.equal(productMatchesCategory({ category: 'khadi-cotton', name: 'Khadi Cotton Embroidery Saree' }, embroidery), true)
})

test('unassigned legacy products match their configured category by title', () => {
  assert.equal(productMatchesCategory({ name: 'Pure Khadi Cotton Embroidery Saree' }, embroidery), true)
  assert.equal(productMatchesCategory({ name: 'Pure Khadi Cotton Saree' }, embroidery), false)
})
