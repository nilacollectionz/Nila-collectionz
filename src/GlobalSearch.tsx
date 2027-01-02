import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Search, X } from 'lucide-react'
import type { Product } from './App'
import { ProductImage } from './ProductImage'
import { getProductImageSrcSet } from './product-images'
import { getProductCategoryLabel, normalizeProductSearchQuery, productMatchesSearch } from './product-search'
import './global-search.css'

type Props={
 products:Product[]
 productsStatus:'loading'|'ready'|'error'
 onClose:()=>void
}

const formatPrice=(value:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(value)

export default function GlobalSearch({products,productsStatus,onClose}:Props){
 const [query,setQuery]=useState('')
 const [closing,setClosing]=useState(false)
 const inputRef=useRef<HTMLInputElement|null>(null)
 const closeTimer=useRef<number|null>(null)
 const navigate=useNavigate()
 const normalizedQuery=normalizeProductSearchQuery(query)
 const results=useMemo(()=>products.filter(product=>product.isActive&&productMatchesSearch(product,normalizedQuery)).slice(0,6),[products,normalizedQuery])
 const closeSearch=useCallback(()=>{
  if(closeTimer.current!==null)return
  setClosing(true)
  closeTimer.current=window.setTimeout(onClose,160)
 },[onClose])

 useEffect(()=>{
  inputRef.current?.focus()
  const previousOverflow=document.body.style.overflow
  const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape')closeSearch()}
  document.body.style.overflow='hidden'
  window.addEventListener('keydown',closeOnEscape)
  return()=>{
   if(closeTimer.current!==null)window.clearTimeout(closeTimer.current)
   document.body.style.overflow=previousOverflow
   window.removeEventListener('keydown',closeOnEscape)
  }
 },[closeSearch])

 const viewAll=()=>{
  const params=new URLSearchParams({search:normalizedQuery})
  navigate(`/collections?${params.toString()}`)
  closeSearch()
 }

 return <div className={`global-search-backdrop${closing?' is-closing':''}`} onClick={event=>{if(event.target===event.currentTarget)closeSearch()}}>
  <section className="global-search-dialog" id="global-search-dialog" role="dialog" aria-modal="true" aria-label="Search sarees">
   <div className="global-search-input-row">
    <Search className="global-search-icon" aria-hidden="true"/>
    <input ref={inputRef} type="search" value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search sarees..." aria-label="Search sarees"/>
    <button type="button" className="global-search-close" aria-label="Close search" onClick={closeSearch}><X aria-hidden="true"/></button>
   </div>
   <div className="global-search-results" aria-live="polite">
    {productsStatus==='loading'&&<p className="global-search-message">Loading sarees...</p>}
    {productsStatus==='error'&&<p className="global-search-message is-error" role="alert">Unable to load sarees right now.</p>}
    {productsStatus==='ready'&&!normalizedQuery&&<p className="global-search-message">Start typing to search our sarees.</p>}
    {productsStatus==='ready'&&normalizedQuery&&results.length===0&&<p className="global-search-message">No matching sarees found.</p>}
    {productsStatus==='ready'&&results.length>0&&normalizedQuery&&<ul className="global-search-list">
     {results.map(product=>{
      const image=[...product.images].sort((a,b)=>a.position-b.position).find(item=>item.isMain)?.url||[...product.images].sort((a,b)=>a.position-b.position)[0]?.url
      return <li key={product._id}><Link to={`/products/${encodeURIComponent(product.slug)}`} className="global-search-result" onClick={closeSearch}>
       {image?<ProductImage className="global-search-thumbnail" src={image} srcSet={getProductImageSrcSet(product.images.find(item=>item.url===image)?.variants)} sizes="52px" alt="" loading="lazy"/>:<span className="global-search-thumbnail is-empty" aria-hidden="true">NC</span>}
       <span className="global-search-product-copy"><strong>{product.name}</strong><small>{getProductCategoryLabel(product.category)}</small></span>
       <span className="global-search-price">{formatPrice(product.price)}</span>
      </Link></li>
     })}
    </ul>}
   </div>
   {productsStatus==='ready'&&normalizedQuery&&<button type="button" className="global-search-view-all" onClick={viewAll}>View All Results</button>}
  </section>
 </div>
}
