import test from 'node:test'
import assert from 'node:assert/strict'
import { getProductImageSrcSet } from './product-images.ts'

test('responsive image source sets use valid unique widths in ascending order',()=>{
 const variants=[
  {key:'large',url:'/api/images/large.webp',width:800},
  {key:'small',url:'/api/images/small.webp',width:240},
  {key:'duplicate',url:'/api/images/replacement.webp',width:800},
  {key:'bad-width',url:'/api/images/bad.webp',width:0},
  {key:'bad-url',url:' ',width:480},
 ]
 assert.equal(getProductImageSrcSet(variants),'/api/images/small.webp 240w, /api/images/replacement.webp 800w')
})

test('images without generated variants use the original source only',()=>{
 assert.equal(getProductImageSrcSet(undefined),'')
 assert.equal(getProductImageSrcSet([]),'')
})
