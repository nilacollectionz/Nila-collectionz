import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router-dom'
import { LayoutDashboard, Package, ShoppingBag, ShoppingCart, Settings, LogOut, MoreHorizontal, MoreVertical, Search, Plus, Eye, EyeOff, LogIn, LockKeyhole, Pencil, Trash2, Menu, X, ChevronDown, CircleAlert, CheckCircle2, Check, ImagePlus, CloudUpload, ArrowLeft, CalendarDays, ArrowUpDown, Phone, Mail, MapPin, House, UserRound, Copy, Truck, Save, RefreshCw, Download, Printer, ChevronLeft, ChevronRight, Clock3, BadgeCheck, PackageCheck, CircleDollarSign, FilterX, GripVertical, ExternalLink, Users, BarChart3, ShieldCheck, FileSpreadsheet, FileText, ChartNoAxesCombined, Tag, Layers } from 'lucide-react'
import { DndContext, closestCenter, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { NavLink } from 'react-router-dom'
import { strToU8, zipSync } from 'fflate'
import { DEFAULT_BANNER_SLIDES, type BannerSlide } from './banner-slides'
import { COLLECTION_CATEGORIES, normalizeCategoryImages, productMatchesCategory, type CategoryImage } from './collection-categories'
import { sanitizeCsvValue } from './csv'
import CheckoutShippingSettings from './CheckoutShippingSettings'
import ShippingLabelsManager from './ShippingLabelsManager'
import { AdminToastProvider } from './AdminToasts'
import { useAdminToasts } from './useAdminToasts'
import { ProductDescriptionEditor } from './ProductDescription'
import { getOrderDisplayNumber } from './order-numbers'
import { AdminFilterDatePicker, AdminFilterDropdown } from './AdminFilterControls'
import { getDateKeyInIst } from './date-filter-utils'
import { ProductImage } from './ProductImage'
import { getProductImageSrcSet, type ProductImageVariant } from './product-images'
import { createResponsiveProductImageVariants } from './optimize-product-image'
import './admin-products.css'
import './admin-overview.css'
import './orders-redesign.css'
import './products-redesign.css'
import './admin-redesign.css'

const formatINR=(n:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(n)
const formatShippingINR=(n:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:Number.isInteger(n)?0:2,maximumFractionDigits:2}).format(n)
const ADMIN_UNAUTHORIZED_EVENT='nila-admin-unauthorized'
type AdminAuthStatus='checking'|'authenticated'|'unauthenticated'|'forbidden'|'error'
let adminSessionRequest:Promise<AdminAuthStatus>|null=null
const checkAdminAccess=()=>{
 if(!adminSessionRequest)adminSessionRequest=(async()=>{
  const adminResponse=await fetch('/api/admin/me')
  if(adminResponse.ok)return'authenticated'
  if(adminResponse.status===401)return'unauthenticated'
  if(adminResponse.status===403)return'forbidden'
  return'error'
 })().finally(()=>{adminSessionRequest=null})
 return adminSessionRequest
}
const safeAdminDestination=(value:string|null|undefined)=>{
 if(!value||!value.startsWith('/admin')||value.startsWith('//')||value.includes('\\'))return'/admin'
 try{
  const parsed=new URL(value,window.location.origin)
  if(parsed.origin!==window.location.origin||(parsed.pathname!=='/admin'&&!parsed.pathname.startsWith('/admin/')))return'/admin'
  return`${parsed.pathname}${parsed.search}${parsed.hash}`
 }catch{return'/admin'}
}
async function adminFetch(input:RequestInfo|URL,init?:RequestInit){const response=await fetch(input,init);if(response.status===401||response.status===403)window.dispatchEvent(new Event(ADMIN_UNAUTHORIZED_EVENT));return response}
type UploadedAdminImage={key:string;url:string;alt?:string;variants?:ProductImageVariant[]}
async function uploadAdminImage(file:File,optimizeProductImage=false):Promise<UploadedAdminImage>{
 const form=new FormData()
 form.append('file',file)
 if(optimizeProductImage){
  const variants=await createResponsiveProductImageVariants(file)
  variants.forEach(variant=>form.append(`variant_${variant.width}`,variant.file,variant.file.name))
 }
 const response=await adminFetch('/api/admin/upload',{method:'POST',body:form})
 const data=await response.json().catch(()=>null) as {key?:unknown;url?:unknown;alt?:unknown;variants?:unknown;error?:unknown}|null
 if(!response.ok||!data||typeof data.key!=='string'||typeof data.url!=='string')throw new Error(typeof data?.error==='string'?data.error:'Unable to upload image')
 const variants=Array.isArray(data.variants)?data.variants.flatMap((variant:unknown)=>{
  if(typeof variant!=='object'||variant===null)return[]
  const value=variant as Record<string,unknown>
  return typeof value.key==='string'&&typeof value.url==='string'&&Number.isSafeInteger(value.width)?[{key:value.key,url:value.url,width:Number(value.width)}]:[]
 }):[]
 return{key:data.key,url:data.url,alt:typeof data.alt==='string'?data.alt:file.name,variants}
}
type CarouselProductOption={_id:string;name:string;slug:string;sku:string;price:number;category?:string;fabricDetails?:string;images:{url:string;alt?:string}[]}
function parseCarouselProducts(value:unknown):CarouselProductOption[]{
 if(!Array.isArray(value))throw new Error('The published product list is invalid.')
 return value.flatMap((entry:unknown)=>{
  if(typeof entry!=='object'||entry===null)return[]
  const product=entry as Record<string,unknown>
  const name=product.name
  const slug=product.slug
  if(typeof product._id!=='string'||typeof name!=='string'||!name.trim()||typeof slug!=='string'||!slug.trim()||product.isActive===false)return[]
  const price=Number(product.price)
  if(!Number.isFinite(price))return[]
  const images=Array.isArray(product.images)?product.images.flatMap((image:unknown)=>{
   if(typeof image!=='object'||image===null)return[]
   const source=image as Record<string,unknown>
   const url=typeof source.key==='string'?`/api/images/${source.key}`:typeof source.url==='string'?source.url:''
   return url?[{url,alt:typeof source.alt==='string'?source.alt:name}]:[]
  }):[]
  return[{_id:product._id,name,slug:slug.trim(),sku:typeof product.sku==='string'&&product.sku?product.sku:'SKU unavailable',price,category:typeof product.category==='string'?product.category:undefined,fabricDetails:typeof product.fabricDetails==='string'?product.fabricDetails:undefined,images}]
 })
}
async function fetchPublishedCarouselProducts(){
 const response=await fetch('/api/products')
 if(!response.ok)throw new Error('Unable to load published sarees.')
 return parseCarouselProducts(await response.json())
}
function carouselProductCategory(product:CarouselProductOption){
 const category=COLLECTION_CATEGORIES.find(item=>item.id===product.category)?.title||product.category||'Uncategorized'
 return category.toLowerCase().replace(/\b\w/g,char=>char.toUpperCase())
}
type AdminAuthContextValue={status:AdminAuthStatus;authenticate:()=>void;unauthenticate:()=>void;retry:()=>void}
const AdminAuthContext=createContext<AdminAuthContextValue|null>(null)
function useAdminAuth(){const context=useContext(AdminAuthContext);if(!context)throw new Error('Admin authentication context is missing');return context}
function AdminAuthProvider({children}:{children:ReactNode}){const [status,setStatus]=useState<AdminAuthStatus>('checking');const requestId=useRef(0);const location=useLocation()
 const retry=useCallback(()=>{const id=++requestId.current;setStatus('checking');void checkAdminAccess().then(nextStatus=>{if(id===requestId.current)setStatus(nextStatus)}).catch(()=>{if(id===requestId.current)setStatus('error')})},[])
 const authenticate=useCallback(()=>{requestId.current++;setStatus('authenticated')},[])
 const unauthenticate=useCallback(()=>{requestId.current++;setStatus('unauthenticated')},[])
 useEffect(()=>{let active=true;const id=++requestId.current;const handleUnauthorized=()=>{const request=++requestId.current;void checkAdminAccess().then(nextStatus=>{if(active&&request===requestId.current)setStatus(nextStatus)}).catch(()=>{if(active&&request===requestId.current)setStatus('error')})};window.addEventListener(ADMIN_UNAUTHORIZED_EVENT,handleUnauthorized);void checkAdminAccess().then(nextStatus=>{if(active&&id===requestId.current)setStatus(nextStatus)}).catch(()=>{if(active&&id===requestId.current)setStatus('error')});return()=>{active=false;window.removeEventListener(ADMIN_UNAUTHORIZED_EVENT,handleUnauthorized)}},[location.pathname])
 return <AdminAuthContext.Provider value={{status,authenticate,unauthenticate,retry}}>{children}</AdminAuthContext.Provider>
}
function Login(){
 const [searchParams]=useSearchParams()
 const location=useLocation()
 const navigate=useNavigate()
 const {authenticate}=useAdminAuth()
 const locationReturnTo=(location.state as {returnTo?:string}|null)?.returnTo
 const returnTo=safeAdminDestination(searchParams.get('returnTo')||locationReturnTo)
 const [error,setError]=useState('')
 const [passwordVisible,setPasswordVisible]=useState(false)
 const [submitting,setSubmitting]=useState(false)
 const submit=async(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault()
  if(submitting)return
  const form=new FormData(event.currentTarget)
  setSubmitting(true)
  setError('')
  try{
   const response=await fetch('/api/admin/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username:form.get('username'),password:form.get('password')})})
   const data=await response.json().catch(()=>({}))
   if(response.ok){authenticate();navigate(returnTo,{replace:true})}
   else setError(data.error||'Login failed')
  }catch{
   setError('Unable to reach the admin API')
  }finally{
   setSubmitting(false)
  }
 }
 return <main className="admin-login">
  <form onSubmit={submit}>
   <img className="admin-login-logo" src="/nila-collectionz-brand.png" alt="Nila Collectionz"/>
   <div className="admin-login-title"><span aria-hidden="true"/><h1>Administrator</h1><span aria-hidden="true"/></div>
   <label className="admin-login-field">
    <span className="admin-login-label"><UserRound aria-hidden="true"/>Username</span>
    <input name="username" required autoComplete="username" placeholder="Enter your username"/>
   </label>
   <label className="admin-login-field">
    <span className="admin-login-label"><LockKeyhole aria-hidden="true"/>Password</span>
    <span className="admin-login-password">
     <input type={passwordVisible?'text':'password'} name="password" required autoComplete="current-password" placeholder="Enter your password"/>
     <button type="button" className="admin-login-password-toggle" aria-label={passwordVisible?'Hide password':'Show password'} aria-pressed={passwordVisible} onClick={()=>setPasswordVisible(visible=>!visible)}>{passwordVisible?<EyeOff aria-hidden="true"/>:<Eye aria-hidden="true"/>}</button>
    </span>
   </label>
   <button className="button admin-login-submit" type="submit" disabled={submitting}>{submitting?<RefreshCw className="admin-login-loading" aria-hidden="true"/>:<LogIn aria-hidden="true"/>}{submitting?'Signing in…':'Sign in'}</button>
   {error&&<p className="admin-login-error" role="alert">{error}</p>}
  </form>
 </main>
}
function AdminTopbar({isMobile,drawerOpen,toggleSidebar,onLogout,onFullLogout}:{isMobile:boolean;drawerOpen:boolean;toggleSidebar:()=>void;onLogout:()=>void;onFullLogout:()=>void}){
 const location=useLocation()
 const navigate=useNavigate()
 const [query,setQuery]=useState('')
 const isOrderDetails=/^\/admin\/orders\/[^/]+$/.test(location.pathname)
 const isNewProductPage=location.pathname==='/admin/products/new'
 const isEditProductPage=/^\/admin\/products\/[^/]+\/edit$/.test(location.pathname)
 const isCustomerPage=location.pathname==='/admin/customers'
 const isReportsPage=location.pathname.startsWith('/admin/reports')
 const page=isOrderDetails?{title:'Order Details',description:'View and manage complete order information.'}:location.pathname.startsWith('/admin/products')?{title:'Products',description:'Manage your boutique catalogue.'}:location.pathname.startsWith('/admin/orders')?{title:'Orders',description:'Manage and fulfil customer orders.'}:location.pathname.startsWith('/admin/customers')?{title:'Customers',description:'Manage customer profiles and purchase history.'}:location.pathname.startsWith('/admin/settings')?{title:'Store Settings',description:'Manage store details and account security.'}:{title:'Overview',description:'Manage your store and customer orders.'}
 const submit=(event:FormEvent)=>{event.preventDefault();const value=query.trim();if(!value)return;const target=location.pathname.startsWith('/admin/orders')?'/admin/orders':'/admin/products';navigate(`${target}?search=${encodeURIComponent(value)}`)}
 return <header className={`admin-topbar${isOrderDetails?' admin-order-details-topbar':''}${isNewProductPage?' add-product-topbar':''}${isEditProductPage?' edit-product-topbar':''}${isCustomerPage?' admin-customers-topbar':''}${isReportsPage?' admin-reports-topbar':''}`}>
  <div className="admin-topbar-heading">{isMobile&&<button className="admin-mobile-toggle" type="button" aria-label={drawerOpen?'Close navigation menu':'Open navigation menu'} aria-expanded={drawerOpen} onClick={toggleSidebar}><Menu/></button>}{!isCustomerPage&&!isReportsPage&&<div><h1>{page.title}</h1><small>{page.description}</small></div>}</div>
  {isOrderDetails&&<nav className="admin-order-breadcrumb" aria-label="Breadcrumb"><Link to="/admin/orders">Orders</Link><ChevronRight aria-hidden="true"/><span aria-current="page">Order Details</span></nav>}
  {location.pathname === '/admin' && <div className="admin-topbar-actions"><form className="admin-global-search" onSubmit={submit}><Search/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search products or orders" aria-label="Search products or orders"/></form><details className="admin-profile-menu"><summary><span>A</span><div><strong>Admin</strong><small>Administrator</small></div><ChevronDown/></summary><div><button type="button" onClick={onLogout}><LogOut/> Logout</button>{window.location.origin==='https://nilacollectionz.in'&&<button type="button" onClick={onFullLogout}><ShieldCheck/> Full security logout</button>}</div></details></div>}
 </header>
}
function AdminShell({children}:{children:ReactNode}){
 const location=useLocation()
 const navigate=useNavigate()
 const [drawerOpen,setDrawerOpen]=useState(false)
 const [isMobile,setIsMobile]=useState(()=>window.matchMedia('(max-width: 820px)').matches)
 const [collapsed,setCollapsed]=useState(()=>{const saved=window.localStorage.getItem('nila-admin-sidebar-collapsed');if(saved!==null)return saved==='true';return window.matchMedia('(max-width: 1100px)').matches})
 const {unauthenticate}=useAdminAuth()
 useEffect(()=>{const mobile=window.matchMedia('(max-width: 820px)');const updateMobile=(event:MediaQueryListEvent)=>{setIsMobile(event.matches);if(!event.matches)setDrawerOpen(false)};mobile.addEventListener('change',updateMobile);return()=>mobile.removeEventListener('change',updateMobile)},[])
 useEffect(()=>{window.localStorage.setItem('nila-admin-sidebar-collapsed',String(collapsed))},[collapsed])
 useEffect(()=>{if(!drawerOpen)return;const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape')setDrawerOpen(false)};window.addEventListener('keydown',closeOnEscape);return()=>window.removeEventListener('keydown',closeOnEscape)},[drawerOpen])
 const closeMobileMenu=()=>{if(isMobile)setDrawerOpen(false)}
 const toggleSidebar=()=>{if(isMobile)setDrawerOpen(open=>!open);else setCollapsed(value=>!value)}
 const logout=async()=>{try{const response=await fetch('/api/admin/logout',{method:'POST'});if(!response.ok)throw new Error('Logout request failed');unauthenticate();navigate('/admin/login',{replace:true})}catch(error){console.error('Unable to log out of the admin panel',error)}}
 const fullSecurityLogout=async()=>{try{const response=await fetch('/api/admin/logout',{method:'POST'});if(!response.ok)throw new Error('Application session logout failed');const accessLogout=new URL('/cdn-cgi/access/logout',window.location.origin);accessLogout.searchParams.set('returnTo',`${window.location.origin}/`);window.location.assign(accessLogout.toString())}catch(error){console.error('Unable to complete full security logout',error);window.alert('Unable to complete full security logout. Please retry.')}}
 return <div className={`admin-shell${collapsed?' sidebar-collapsed':''}${drawerOpen?' sidebar-drawer-open':''}`}>
  {isMobile&&drawerOpen&&<button className="admin-backdrop" type="button" aria-label="Close admin menu" onClick={()=>setDrawerOpen(false)}/>}
  <aside id="admin-sidebar" className={isMobile&&!drawerOpen?'closed':'open'} aria-hidden={isMobile&&!drawerOpen} inert={isMobile&&!drawerOpen} style={{overflow:isMobile?'hidden':'visible'}}>
   <button className="admin-brand admin-brand-toggle" type="button" aria-label={collapsed?'Expand Sidebar':'Collapse Sidebar'} aria-expanded={!collapsed} title={collapsed?'Expand Sidebar':'Collapse Sidebar'} onClick={toggleSidebar}><span>NILA</span><small>COLLECTIONZ</small><svg className="admin-brand-lotus" viewBox="0 0 36 24" aria-hidden="true"><path d="M18 21C12 17 10 12 18 4c8 8 6 13 0 17Z"/><path d="M18 21C12 18 5 18 3 10c8-1 13 3 15 11ZM18 21c6-3 13-3 15-11-8-1-13 3-15 11Z"/><path d="M18 21V7"/></svg></button>
   <button className="admin-sidebar-close" type="button" aria-label="Close navigation menu" onClick={()=>setDrawerOpen(false)}><X aria-hidden="true"/></button>
   <p className="admin-menu-label">MENU</p>
   <nav>
    <NavLink to="/admin" end data-tooltip="Overview" aria-label="Overview" onClick={closeMobileMenu}><LayoutDashboard/> <span>Overview</span></NavLink>
    <NavLink to="/admin/products" data-tooltip="Products" aria-label="Products" onClick={closeMobileMenu}><Package/> <span>Products</span></NavLink>
    <NavLink to="/admin/orders" data-tooltip="Orders" aria-label="Orders" onClick={closeMobileMenu}><ShoppingBag/> <span>Orders</span></NavLink>
    <NavLink to="/admin/customers" data-tooltip="Customers" aria-label="Customers" onClick={closeMobileMenu}><Users/> <span>Customers</span></NavLink>
    <NavLink to="/admin/reports" data-tooltip="Reports" aria-label="Reports" onClick={closeMobileMenu}><BarChart3/> <span>Reports</span></NavLink>
    <NavLink to="/admin/settings" data-tooltip="Settings" aria-label="Settings" onClick={closeMobileMenu}><Settings/> <span>Settings</span></NavLink>
   </nav>
   <svg className="admin-sidebar-botanical" viewBox="0 0 140 90" aria-hidden="true"><path d="M20 88C38 62 44 38 30 18M45 88c2-28 18-48 38-63M91 88c-3-21 5-42 24-56"/><path d="M31 22c-9-7-11-16-5-23 8 3 12 10 9 18 7-9 15-10 21-4-2 9-9 13-20 12 10 4 12 12 5 19-8-3-12-10-10-18-3 9-10 12-18 7 2-8 8-12 18-11Z"/></svg>
   {location.pathname==='/admin'&&<button className="admin-logout" data-tooltip="Logout" aria-label="Logout" onClick={logout}><LogOut/> <span>Logout</span></button>}
  </aside>
  <main><AdminTopbar isMobile={isMobile} drawerOpen={drawerOpen} toggleSidebar={toggleSidebar} onLogout={logout} onFullLogout={fullSecurityLogout}/>{children}</main>
 </div>
}
const isCompletedSalesOrder=(order:AdminOrder)=>String(order.orderStatus||'').toLowerCase()!=='cancelled'&&(String(order.paymentStatus||'').toLowerCase()==='paid'||String(order.orderStatus||'').toLowerCase()==='delivered')
const SALES_PERIOD_OPTIONS=[{value:'7',label:'Last 7 Days'},{value:'30',label:'Last 30 Days'},{value:'month',label:'This Month'}] as const
function SalesPeriodDropdown({value,onChange}:{value:string;onChange:(value:string)=>void}){
 const [open,setOpen]=useState(false)
 const [activeIndex,setActiveIndex]=useState(()=>SALES_PERIOD_OPTIONS.findIndex(option=>option.value===value))
 const id=useId()
 const rootRef=useRef<HTMLDivElement|null>(null)
 const triggerRef=useRef<HTMLButtonElement|null>(null)
 const optionRefs=useRef<Array<HTMLButtonElement|null>>([])
 const selectedIndex=SALES_PERIOD_OPTIONS.findIndex(option=>option.value===value)
 const selectedOption=SALES_PERIOD_OPTIONS[selectedIndex]||SALES_PERIOD_OPTIONS[0]
 useEffect(()=>{
  if(!open)return
  const closeOutside=(event:PointerEvent)=>{if(event.target instanceof Node&&!rootRef.current?.contains(event.target))setOpen(false)}
  document.addEventListener('pointerdown',closeOutside)
  return()=>document.removeEventListener('pointerdown',closeOutside)
 },[open])
 useEffect(()=>{if(open)optionRefs.current[activeIndex]?.focus()},[open,activeIndex])
 const selectOption=(index:number)=>{
  const option=SALES_PERIOD_OPTIONS[index]
  if(!option)return
  onChange(option.value)
  setActiveIndex(index)
  setOpen(false)
  triggerRef.current?.focus()
 }
 const openMenu=(index=selectedIndex)=>{setActiveIndex(index);setOpen(true)}
 const handleTriggerKeyDown=(event:React.KeyboardEvent<HTMLButtonElement>)=>{
  if(event.key==='ArrowDown'||event.key==='ArrowUp'||event.key==='Enter'||event.key===' '){
   event.preventDefault()
   if(!open)openMenu(event.key==='ArrowUp'?SALES_PERIOD_OPTIONS.length-1:selectedIndex)
   else optionRefs.current[activeIndex]?.focus()
  }else if(event.key==='Escape'&&open){
   event.preventDefault()
   setOpen(false)
  }
 }
 const handleMenuKeyDown=(event:React.KeyboardEvent<HTMLDivElement>)=>{
  if(event.key==='Escape'){event.preventDefault();setOpen(false);triggerRef.current?.focus();return}
  let nextIndex:number
  if(event.key==='ArrowDown')nextIndex=(activeIndex+1)%SALES_PERIOD_OPTIONS.length
  else if(event.key==='ArrowUp')nextIndex=(activeIndex-1+SALES_PERIOD_OPTIONS.length)%SALES_PERIOD_OPTIONS.length
  else if(event.key==='Home')nextIndex=0
  else if(event.key==='End')nextIndex=SALES_PERIOD_OPTIONS.length-1
  else if(event.key==='Enter'||event.key===' '){event.preventDefault();selectOption(activeIndex);return}
  else return
  event.preventDefault()
  setActiveIndex(nextIndex)
  optionRefs.current[nextIndex]?.focus()
 }
 return <div className="overview-chart-period">
  <span className="overview-period-label">Period</span>
  <div className="overview-period-dropdown" ref={rootRef}>
   <button ref={triggerRef} className="overview-period-trigger" type="button" aria-label={`Period: ${selectedOption.label}`} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={()=>open?setOpen(false):openMenu()} onKeyDown={handleTriggerKeyDown}>
    <CalendarDays aria-hidden="true"/>
    <span>{selectedOption.label}</span>
    <ChevronDown className={open?'open':''} aria-hidden="true"/>
   </button>
   {open&&<div className="overview-period-menu" id={id} role="menu" aria-label="Sales period" onKeyDown={handleMenuKeyDown}>
    {SALES_PERIOD_OPTIONS.map((option,index)=><button key={option.value} ref={element=>{optionRefs.current[index]=element}} type="button" role="menuitemradio" aria-checked={option.value===value} tabIndex={activeIndex===index?0:-1} className={`overview-period-option${option.value===value?' selected':''}`} onFocus={()=>setActiveIndex(index)} onClick={()=>selectOption(index)}>{option.label}{option.value===value&&<Check aria-hidden="true"/>}</button>)}
   </div>}
  </div>
 </div>
}
function SalesOverviewChart({orders,range,onRangeChange}:{orders:AdminOrder[];range:string;onRangeChange:(value:string)=>void}){
 const points=useMemo(()=>{
  const now=new Date()
  const start=new Date(now)
  start.setHours(0,0,0,0)
  if(range==='month')start.setDate(1)
  else start.setDate(start.getDate()-Number(range)+1)
  const values=new Map<string,number>()
  orders.filter(isCompletedSalesOrder).forEach(order=>{
   const date=new Date(order.createdAt||0)
   if(Number.isNaN(date.getTime())||date<start||date>now)return
   const key=date.toISOString().slice(0,10)
   values.set(key,(values.get(key)||0)+Number(order.total||0))
  })
  const days=range==='month'?now.getDate():Number(range)
  return Array.from({length:days},(_,index)=>{
   const date=new Date(start)
   date.setDate(start.getDate()+index)
   const key=date.toISOString().slice(0,10)
   return{date:key,label:new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short'}).format(date),value:values.get(key)||0}
  })
 },[orders,range])
 const hasSales=points.some(point=>point.value>0)
 const max=hasSales?Math.max(...points.map(point=>point.value)):0
 const chartMax=hasSales?max:100
 const width=760,height=250,pad=34
 const coordinates=points.map((point,index)=>({x:pad+(index*(width-pad*2)/Math.max(1,points.length-1)),y:height-pad-(point.value/(hasSales?max:1))*(height-pad*2),point}))
 const polyline=coordinates.map(item=>`${item.x},${item.y}`).join(' ')
 const area=coordinates.length?`M ${coordinates[0].x} ${height-pad} L ${coordinates.map(item=>`${item.x} ${item.y}`).join(' L ')} L ${coordinates[coordinates.length-1].x} ${height-pad} Z`:''
 return <section className="overview-chart-card">
  <header><div><p>Sales performance</p><h2>Sales Overview</h2></div><SalesPeriodDropdown value={range} onChange={onRangeChange}/></header>
  <div className="overview-chart-wrap">
   <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Completed sales over time">
    <defs><linearGradient id="sales-area" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#9C6743" stopOpacity=".24"/><stop offset="100%" stopColor="#9C6743" stopOpacity=".02"/></linearGradient></defs>
    <line x1={pad} y1={pad} x2={pad} y2={height-pad} className="overview-chart-axis"/>
    <line x1={pad} y1={height-pad} x2={width-pad} y2={height-pad} className="overview-chart-axis"/>
    {[0,.25,.5,.75,1].map(ratio=><g key={ratio}><line x1={pad} y1={pad+(height-pad*2)*ratio} x2={width-pad} y2={pad+(height-pad*2)*ratio} className="overview-chart-grid"/><text x={pad-8} y={pad+(height-pad*2)*ratio+4} textAnchor="end" className="overview-chart-y-label">{formatINR(chartMax*(1-ratio))}</text></g>)}
    <path d={area} fill="url(#sales-area)"/><polyline points={polyline} className="overview-chart-line"/>
    {coordinates.map(item=><circle key={item.point.date} cx={item.x} cy={item.y} r="4" className="overview-chart-point"><title>{item.point.label}: {formatINR(item.point.value)}</title></circle>)}
   </svg>
   <div className="overview-chart-labels">{[0,Math.floor((points.length-1)/2),points.length-1].map(index=><span key={points[index]?.date}>{points[index]?.label}</span>)}</div>
   {!hasSales&&<div className="overview-chart-empty-note"><CircleDollarSign/><span>No completed sales in this period</span></div>}
  </div>
 </section>
}
function BestSellingProducts({orders,products}:{orders:AdminOrder[];products:any[]}){const ranked=useMemo(()=>{const map=new Map<string,{name:string;quantity:number;revenue:number;image?:string}>();orders.filter(isCompletedSalesOrder).forEach(order=>{(order.items||[]).forEach(item=>{const key=item.productId||item.sku||item.name||'item';const quantity=Number(item.quantity||0);const revenue=Number(item.total??Number(item.unitPrice||0)*quantity);const product=products.find(entry=>entry._id===item.productId||entry.sku===item.sku);const current=map.get(key)||{name:item.name||product?.name||'Product',quantity:0,revenue:0,image:item.image||product?.images?.[0]?.url};map.set(key,{...current,quantity:current.quantity+quantity,revenue:current.revenue+revenue})})});return [...map.values()].sort((a,b)=>b.quantity-a.quantity).slice(0,5)},[orders,products]);return <section className="overview-best-card"><header><div><p>Top products</p><h2>Best Selling Products</h2></div><Link to="/admin/products">View All</Link></header>{ranked.length?<div>{ranked.map((product,index)=><article key={product.name}><span className="overview-best-rank">{index+1}</span><div className="overview-best-image">{product.image?<img src={product.image} alt={product.name}/>:<Package/>}</div><div><strong>{product.name}</strong><small>{product.quantity} sold</small></div><b>{formatINR(product.revenue)}</b></article>)}</div>:<div className="overview-best-empty"><Package/><strong>No sales yet</strong><p>Best-selling products will appear after completed sales.</p><Link to="/admin/products">View Products</Link></div>}</section>}
function Dashboard(){const [d,setD]=useState<any>(null);const [salesOrders,setSalesOrders]=useState<AdminOrder[]>([]);const [products,setProducts]=useState<any[]>([]);const [range,setRange]=useState('7');useEffect(()=>{adminFetch('/api/admin/dashboard').then(r=>r.ok?r.json():{totalProducts:0,activeProducts:0,totalOrders:0,pendingOrders:0,totalSales:0,recentOrders:[]}).then(setD)},[]);useEffect(()=>{adminFetch('/api/admin/orders').then(r=>r.ok?r.json():[]).then(data=>setSalesOrders(Array.isArray(data)?data:[])).catch(()=>setSalesOrders([]))},[]);useEffect(()=>{adminFetch('/api/admin/products').then(r=>r.ok?r.json():[]).then(data=>setProducts(Array.isArray(data)?data:[])).catch(()=>setProducts([]))},[]);if(!d)return <div className="overview-page"><div className="admin-page-loading">Loading dashboard…</div></div>;const kpis=[{label:'Total Products',value:d.totalProducts,description:'Products currently in your catalogue',tone:'brown',icon:<Package/>},{label:'Total Orders',value:d.totalOrders,description:'Orders received across the store',tone:'gold',icon:<ShoppingBag/>},{label:'Pending Orders',value:d.pendingOrders,description:'Orders awaiting confirmation',tone:'terracotta',icon:<CircleAlert/>}];return <div className="overview-page"><section className="overview-kpi-grid" aria-label="Store overview statistics">{kpis.map(kpi=><article className="overview-kpi-card" key={kpi.label}><div className={`overview-kpi-icon ${kpi.tone}`}>{kpi.icon}</div><div className="overview-kpi-copy"><h2>{kpi.label}</h2><strong>{kpi.value}</strong><p>{kpi.description}</p></div></article>)}</section><div className="overview-analytics-grid"><SalesOverviewChart orders={salesOrders} range={range} onRangeChange={setRange}/><BestSellingProducts orders={salesOrders} products={products}/></div><section className="overview-orders-card"><header className="overview-orders-header"><div><span className="overview-orders-icon"><ShoppingBag/></span><div><h2>Recent Orders</h2><p>Latest customer orders</p></div></div><Link className="overview-view-orders" to="/admin/orders">View All Orders <span aria-hidden="true">→</span></Link></header><div className="overview-table-wrap"><table className="overview-orders-table"><thead><tr><th>Order ID</th><th>Customer Name</th><th>Order Date</th><th>Items</th><th className="amount">Order Amount</th><th>Status</th><th>Actions</th></tr></thead><tbody>{d.recentOrders?.length?d.recentOrders.map((o:any)=>{const name=o.customer?.name||'Customer';const displayNumber=getOrderDisplayNumber(o);const reference=o.orderNumber||o._id;return <tr key={o._id||reference}><td><Link to={`/admin/orders/${encodeURIComponent(reference)}`}>{displayNumber}</Link></td><td><span className="overview-customer"><i>{name.charAt(0).toUpperCase()}</i>{name}</span></td><td>{orderDate(o.createdAt)}</td><td>{orderItemCount(o)}</td><td className="amount">{formatINR(o.total)}</td><td><span className={`overview-status ${String(o.orderStatus||'pending').toLowerCase()==='confirmed'?'confirmed':'pending'} `}><i/> {o.orderStatus||'Pending'}</span></td><td><Link className="overview-order-action" to={`/admin/orders/${encodeURIComponent(reference)}`} aria-label={`View order ${displayNumber}`}><MoreHorizontal/></Link></td></tr>}):<tr><td colSpan={7} className="overview-empty">No recent orders.</td></tr>}</tbody></table></div></section></div>}
type ProductFilterCategory={id:string;title:string}
type ProductFilterOption={value:string;label:string;indicator?:'green'|'gray'|'amber'|'red'}

const readProductFilterCategories=(value:unknown):ProductFilterCategory[]=>{
 if(!Array.isArray(value))return[]
 const seen=new Set<string>()
 return value.reduce<ProductFilterCategory[]>((categories,entry)=>{
  const id=typeof entry?.id==='string'?entry.id.trim():''
  const title=typeof entry?.title==='string'?entry.title.trim():''
  if(!id||!title||seen.has(id))return categories
  seen.add(id)
  categories.push({id,title})
  return categories
 },[]).sort((first,second)=>first.title.localeCompare(second.title))
}

function ProductFilterDropdown({label,value,options,open,onToggle,onClose,onSelect}:{label:string;value:string;options:ProductFilterOption[];open:boolean;onToggle:()=>void;onClose:()=>void;onSelect:(value:string)=>void}){
 const id=useId()
 const [activeIndex,setActiveIndex]=useState(0)
 const [position,setPosition]=useState<{left:number;top:number;width:number;maxHeight:number}|null>(null)
 const triggerRef=useRef<HTMLButtonElement|null>(null)
 const menuRef=useRef<HTMLDivElement|null>(null)
 const optionRefs=useRef<Array<HTMLButtonElement|null>>([])
 const selectedIndex=Math.max(0,options.findIndex(option=>option.value===value))
 const selectedOption=options[selectedIndex]
 const updatePosition=useCallback(()=>{
  const trigger=triggerRef.current
  if(!trigger)return
  const rect=trigger.getBoundingClientRect()
  const gap=7
  const edge=8
  const below=window.innerHeight-rect.bottom-gap-edge
  const above=rect.top-gap-edge
  const placeAbove=below<200&&above>below
  const available=Math.max(96,Math.min(280,placeAbove?above:below))
  const width=Math.min(rect.width,window.innerWidth-edge*2)
  const left=Math.max(edge,Math.min(rect.left,window.innerWidth-width-edge))
  const top=placeAbove?Math.max(edge,rect.top-gap-available):Math.min(rect.bottom+gap,window.innerHeight-available-edge)
  const next={left,top,width,maxHeight:available}
  setPosition(current=>current&&current.left===next.left&&current.top===next.top&&current.width===next.width&&current.maxHeight===next.maxHeight?current:next)
 },[])

 useEffect(()=>{
  if(!open)return
  const closeOutside=(event:PointerEvent)=>{
   if(!(event.target instanceof Node)||triggerRef.current?.contains(event.target)||menuRef.current?.contains(event.target))return
   onClose()
  }
  const closeOnEscape=(event:KeyboardEvent)=>{
   if(event.key!=='Escape')return
   event.preventDefault()
   onClose()
   triggerRef.current?.focus()
  }
  document.addEventListener('pointerdown',closeOutside)
  document.addEventListener('keydown',closeOnEscape)
  return()=>{
   document.removeEventListener('pointerdown',closeOutside)
   document.removeEventListener('keydown',closeOnEscape)
  }
 },[onClose,open])

 useLayoutEffect(()=>{
  if(!open)return
  updatePosition()
  const refreshPosition=()=>updatePosition()
  window.addEventListener('resize',refreshPosition)
  window.addEventListener('scroll',refreshPosition,true)
  return()=>{
   window.removeEventListener('resize',refreshPosition)
   window.removeEventListener('scroll',refreshPosition,true)
  }
 },[open,updatePosition])

 useEffect(()=>{
  if(open&&position)optionRefs.current[activeIndex]?.focus()
 },[activeIndex,open,position])

 const chooseOption=(index:number)=>{
  const option=options[index]
  if(!option)return
  onSelect(option.value)
  onClose()
  triggerRef.current?.focus()
 }
 const openMenu=(index=selectedIndex)=>{
  setActiveIndex(Math.max(0,Math.min(index,options.length-1)))
  updatePosition()
  onToggle()
 }
 const handleTriggerKeyDown=(event:React.KeyboardEvent<HTMLButtonElement>)=>{
  if((event.key==='ArrowDown'||event.key==='ArrowUp')&&!open){
   event.preventDefault()
   openMenu(event.key==='ArrowUp'?options.length-1:selectedIndex)
  }else if(event.key==='Escape'&&open){
   event.preventDefault()
   onClose()
  }
 }
 const handleMenuKeyDown=(event:React.KeyboardEvent<HTMLDivElement>)=>{
  if(event.key==='Escape'){
   event.preventDefault()
   onClose()
   triggerRef.current?.focus()
   return
  }
  let nextIndex:number
  if(event.key==='ArrowDown')nextIndex=(activeIndex+1)%options.length
  else if(event.key==='ArrowUp')nextIndex=(activeIndex-1+options.length)%options.length
  else if(event.key==='Home')nextIndex=0
  else if(event.key==='End')nextIndex=options.length-1
  else if(event.key==='Enter'||event.key===' '){event.preventDefault();chooseOption(activeIndex);return}
  else return
  event.preventDefault()
  setActiveIndex(nextIndex)
  optionRefs.current[nextIndex]?.focus()
 }

 return <div className="product-filter-dropdown">
  <button ref={triggerRef} type="button" className="product-filter-trigger" aria-label={`${label}: ${selectedOption?.label||''}`} aria-haspopup="listbox" aria-expanded={open} aria-controls={id} onClick={()=>open?onClose():openMenu()} onKeyDown={handleTriggerKeyDown}>
   <span className="product-filter-trigger-value">
    {selectedOption?.indicator&&<i className={`product-filter-indicator ${selectedOption.indicator}`} aria-hidden="true"/>}
    <span>{selectedOption?.label||label}</span>
   </span>
   <ChevronDown className={open?'is-open':''} aria-hidden="true"/>
  </button>
  {open&&position&&createPortal(
   <div ref={menuRef} id={id} className="product-filter-menu" role="listbox" aria-label={label} style={{left:position.left,top:position.top,width:position.width,maxHeight:position.maxHeight}} onKeyDown={handleMenuKeyDown}>
    {options.map((option,index)=><button key={option.value} ref={element=>{optionRefs.current[index]=element}} type="button" role="option" aria-selected={option.value===value} tabIndex={activeIndex===index?0:-1} className={`product-filter-option${option.value===value?' is-selected':''}`} onFocus={()=>setActiveIndex(index)} onClick={()=>chooseOption(index)}>
     <span className="product-filter-option-label">{option.indicator&&<i className={`product-filter-indicator ${option.indicator}`} aria-hidden="true"/>}{option.label}</span>
     {option.value===value&&<Check aria-hidden="true"/>}
    </button>)}
   </div>,
   document.body
  )}
 </div>
}

const PRODUCT_STOCK_FILTERS:ProductFilterOption[]=[
 {value:'all',label:'All Stock'},
 {value:'published',label:'Published',indicator:'green'},
 {value:'draft',label:'Draft',indicator:'gray'},
 {value:'in',label:'In Stock',indicator:'green'},
 {value:'low',label:'Low Stock',indicator:'amber'},
 {value:'out',label:'Out of Stock',indicator:'red'},
]

function Products(){
 const {notify}=useAdminToasts()
 const [items,setItems]=useState<any[]>([])
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [categoryError,setCategoryError]=useState('')
 const [categoriesLoading,setCategoriesLoading]=useState(true)
 const [categoryOptions,setCategoryOptions]=useState<ProductFilterCategory[]>([])
 const [lowStockThreshold,setLowStockThreshold]=useState(5)
 const [searchParams,setSearchParams]=useSearchParams()
 const search=searchParams.get('search')||''
 const setSearch=(value:string)=>setSearchParams(current=>{const next=new URLSearchParams(current);if(value)next.set('search',value);else next.delete('search');return next},{replace:true})
 const [category,setCategory]=useState('all')
 const [stock,setStock]=useState('all')
 const [openFilter,setOpenFilter]=useState<'category'|'stock'|null>(null)
 const [deleteTarget,setDeleteTarget]=useState<any>(null)
 const [deleting,setDeleting]=useState(false)

 const load=useCallback(()=>{
  setLoading(true)
  setError('')
  adminFetch('/api/admin/products').then(response=>response.ok?response.json():Promise.reject(new Error('Unable to load products'))).then((products:any[])=>setItems(Array.isArray(products)?products.filter(product=>product&&product.name&&product.sku&&Number.isFinite(Number(product.price))&&Number.isInteger(Number(product.stockQuantity))).map(product=>({...product,price:Number(product.price),stockQuantity:Number(product.stockQuantity),images:Array.isArray(product.images)?product.images.map((image:any)=>({...image,url:image?.key?`/api/images/${image.key}`:image?.url})):[]})):[])).catch(()=>setError('Unable to load products')).finally(()=>setLoading(false))
 },[])
 const loadCategorySettings=useCallback(async()=>{
  setCategoryError('')
  try{
   const response=await adminFetch('/api/settings')
   if(!response.ok)throw new Error('Unable to load configured product categories.')
   const settings=await response.json()
   const categories=readProductFilterCategories(settings?.categoryImages)
   const threshold=Number(settings?.lowStockThreshold??5)
   setCategoryOptions(categories)
   setLowStockThreshold(Number.isFinite(threshold)?Math.max(0,threshold):5)
   setCategory(current=>current==='all'||categories.some(option=>option.id===current)?current:'all')
  }catch(reason){
   setCategoryError(reason instanceof Error?reason.message:'Unable to load configured product categories.')
  }finally{
   setCategoriesLoading(false)
  }
 },[])

 useEffect(()=>{const timer=window.setTimeout(()=>void load(),0);return()=>window.clearTimeout(timer)},[load])
 useEffect(()=>{
  const timer=window.setTimeout(()=>void loadCategorySettings(),0)
  const refreshCategories=()=>void loadCategorySettings()
  window.addEventListener('focus',refreshCategories)
  return()=>{window.clearTimeout(timer);window.removeEventListener('focus',refreshCategories)}
 },[loadCategorySettings])
 useEffect(()=>{const closeMenus=()=>document.querySelectorAll<HTMLDetailsElement>('.product-action-menu[open]').forEach(menu=>menu.removeAttribute('open'));const handleClick=(event:MouseEvent)=>{if(!(event.target instanceof Element)||!event.target.closest('.product-action-menu'))closeMenus()};const handleKey=(event:KeyboardEvent)=>{if(event.key==='Escape')closeMenus()};document.addEventListener('click',handleClick);document.addEventListener('keydown',handleKey);return()=>{document.removeEventListener('click',handleClick);document.removeEventListener('keydown',handleKey)}},[])

 const remove=async()=>{
  if(!deleteTarget)return
  setDeleting(true)
  try{
   const response=await adminFetch(`/api/admin/products/${deleteTarget._id}`,{method:'DELETE'})
   if(!response.ok)throw new Error()
   setItems(old=>old.filter(product=>product._id!==deleteTarget._id))
   notify('success','Product deleted.')
   setDeleteTarget(null)
  }catch{
   notify('error','Unable to delete product.')
  }finally{
   setDeleting(false)
  }
 }
 const categoryName=(product:any)=>product.category?categoryOptions.find(option=>option.id===product.category)?.title||product.category:product.fabricDetails?.trim()||product.color?.trim()||'Cotton Saree'
 const visible=items.filter(product=>{
  const term=`${product.name} ${product.sku}`.toLowerCase()
  const matchesSearch=term.includes(search.toLowerCase())
  const selectedCategory=categoryOptions.find(option=>option.id===category)
  const matchesCategory=category==='all'||Boolean(selectedCategory&&productMatchesCategory(product,selectedCategory))
  const quantity=Number(product.stockQuantity)||0
  const matchesStock=stock==='all'
   ||(stock==='published'&&product.isActive===true)
   ||(stock==='draft'&&product.isActive===false)
   ||(stock==='in'&&quantity>lowStockThreshold)
   ||(stock==='low'&&quantity>0&&quantity<=lowStockThreshold)
   ||(stock==='out'&&quantity<=0)
  return matchesSearch&&matchesCategory&&matchesStock
 })
 const lowStock=items.filter(product=>product.stockQuantity<=5).length
 const categoryFilterOptions:ProductFilterOption[]=[{value:'all',label:'All Categories'},...categoryOptions.map(option=>({value:option.id,label:option.title}))]
 const closeFilter=useCallback(()=>setOpenFilter(null),[])
 const toggleCategoryFilter=useCallback(()=>setOpenFilter(current=>current==='category'?null:'category'),[])
 const toggleStockFilter=useCallback(()=>setOpenFilter(current=>current==='stock'?null:'stock'),[])
 const selectCategory=useCallback((value:string)=>{setCategory(value);setOpenFilter(null)},[])
 const selectStock=useCallback((value:string)=>{setStock(value);setOpenFilter(null)},[])

 return <>
  <div className="admin-page-heading products-page-heading"><Link className="admin-primary-button" to="/admin/products/new"><Plus/> Add Product</Link></div>
  <div className="product-toolbar">
   <label className="admin-search"><Search/><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search products or SKU" aria-label="Search products or SKU"/></label>
   <div className="admin-filter"><ProductFilterDropdown label="Category" value={category} options={categoryFilterOptions} open={openFilter==='category'} onToggle={toggleCategoryFilter} onClose={closeFilter} onSelect={selectCategory}/></div>
   <div className="admin-filter"><ProductFilterDropdown label="Stock" value={stock} options={PRODUCT_STOCK_FILTERS} open={openFilter==='stock'} onToggle={toggleStockFilter} onClose={closeFilter} onSelect={selectStock}/></div>
  </div>
  {categoryError&&<div className="admin-error product-filter-error" role="alert"><span>{categoryError}</span><button type="button" onClick={()=>void loadCategorySettings()}>Try again</button></div>}
  {categoriesLoading&&<span className="sr-only" role="status">Loading product categories…</span>}
  <div className="product-stats"><article><div className="stat-icon"><Package/></div><div><span>Total Products</span><b>{items.length}</b></div></article><article><div className="stat-icon warning"><CircleAlert/></div><div><span>Low Stock</span><b>{lowStock}</b></div></article></div>
  {error&&<div className="admin-error"><span>{error}</span><button type="button" onClick={load}>Try again</button></div>}
  <section className="products-table-card"><div className="product-table-scroll"><div className="product-table-head"><span>Product</span><span>Price</span><span>Stock</span><span>Status</span><span>Actions</span></div>
   {loading?<div className="products-loading"><span/><p>Loading products…</p></div>:visible.length?visible.map(product=><article className="product-table-row" key={product._id}>
    <div className="admin-product-name">{product.images?.[0]?.url?<ProductImage src={product.images[0].url} srcSet={getProductImageSrcSet(product.images[0].variants)} sizes="(max-width: 767px) 52px, 56px" alt={product.name} loading="lazy"/>:<span className="admin-product-placeholder">NC</span>}<div><strong>{product.name}</strong><small>{categoryName(product)} · {product.sku}</small></div></div>
    <span className="admin-product-price">{formatINR(product.price)}</span>
    <div className={product.stockQuantity<=5?'admin-stock low':'admin-stock'}><strong>{product.stockQuantity}</strong><span>{product.stockQuantity===1?'piece':'pieces'}</span></div>
    <span><b className={product.isActive?'product-status active':'product-status draft'}>{product.isActive?'Published':'Draft'}</b></span>
    <div className="product-actions"><details className="product-action-menu"><summary aria-label={`Actions for ${product.name}`}><MoreHorizontal size={19}/></summary><div className="product-action-popover"><Link to={`/products/${product.slug}`} target="_blank" rel="noreferrer"><Eye/>View product</Link><Link to={`/admin/products/${product._id}/edit`}><Pencil/>Edit product</Link><button type="button" onClick={()=>setDeleteTarget(product)}><Trash2/>Delete product</button></div></details></div>
   </article>):<div className="products-empty"><div className="empty-icon"><Package/></div><h2>{items.length?'No matching products':'No products added yet'}</h2><p>{items.length?'Try changing your search or filters.':'Add your first product to publish it to the collection.'}</p>{!items.length&&<Link className="admin-primary-button" to="/admin/products/new"><Plus/> Add Product</Link>}</div>}
  </div></section>
  {deleteTarget&&<div className="admin-modal-backdrop" role="presentation"><div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="delete-title"><div className="admin-modal-icon"><Trash2/></div><h2 id="delete-title">Delete product?</h2><p><strong>{deleteTarget.name}</strong> will be permanently removed from the catalogue.</p><div><button type="button" className="admin-secondary-button" onClick={()=>setDeleteTarget(null)}>Cancel</button><button type="button" className="admin-danger-button" disabled={deleting} onClick={remove}>{deleting?'Deleting…':'Delete Product'}</button></div></div></div>}
  <Outlet context={load}/>
 </>
}
 type ProductCategoryOption={id:string;title:string}
 function ProductCategorySelect({value,labelId,options,disabled,onChange}:{value:string;labelId:string;options:ProductCategoryOption[];disabled:boolean;onChange:(value:string)=>void}){
  const listboxId=useId()
  const selectedValueId=useId()
  const [open,setOpen]=useState(false)
  const [renderMenu,setRenderMenu]=useState(false)
  const [closing,setClosing]=useState(false)
  const [search,setSearch]=useState('')
  const [activeIndex,setActiveIndex]=useState(0)
  const [focusSearchOnOpen,setFocusSearchOnOpen]=useState(false)
  const [restoreTriggerFocus,setRestoreTriggerFocus]=useState(false)
  const [position,setPosition]=useState<{top:number;left:number;width:number;maxHeight:number;above:boolean}|null>(null)
  const rootRef=useRef<HTMLDivElement>(null)
  const triggerRef=useRef<HTMLButtonElement>(null)
  const menuRef=useRef<HTMLDivElement>(null)
  const searchRef=useRef<HTMLInputElement>(null)
  const menuOptions=[{id:'',title:'Select Category'},...options]
  const normalizedSearch=search.trim().toLocaleLowerCase()
  const filteredOptions=normalizedSearch?menuOptions.filter(option=>option.title.toLocaleLowerCase().includes(normalizedSearch)):menuOptions
  const selectedIndex=Math.max(0,menuOptions.findIndex(option=>option.id===value))
  const closeMenu=useCallback((restoreFocus:boolean)=>{
   setOpen(false)
   setClosing(true)
   setRestoreTriggerFocus(restoreFocus)
  },[])
  const openMenu=useCallback((focusSearch:boolean)=>{
   if(disabled)return
   setSearch('')
   setActiveIndex(selectedIndex)
   setPosition(null)
   setFocusSearchOnOpen(focusSearch)
   setRestoreTriggerFocus(false)
   setClosing(false)
   setRenderMenu(true)
   setOpen(true)
  },[disabled,selectedIndex])
  const focusOption=(index:number)=>{
   if(!filteredOptions.length)return
   const nextIndex=(index+filteredOptions.length)%filteredOptions.length
   setActiveIndex(nextIndex)
   menuRef.current?.querySelector<HTMLButtonElement>(`[data-category-option-index="${nextIndex}"]`)?.focus()
  }
  const selectOption=(option:ProductCategoryOption)=>{
   onChange(option.id)
   closeMenu(true)
  }
  useEffect(()=>{
   if(!open)return
   const handlePointerDown=(event:PointerEvent)=>{
    if(!(event.target instanceof Node)||rootRef.current?.contains(event.target)||menuRef.current?.contains(event.target))return
    closeMenu(false)
   }
   const handleFocusIn=(event:FocusEvent)=>{
    if(!(event.target instanceof Node)||rootRef.current?.contains(event.target)||menuRef.current?.contains(event.target))return
    closeMenu(false)
   }
   document.addEventListener('pointerdown',handlePointerDown)
   document.addEventListener('focusin',handleFocusIn)
   return()=>{document.removeEventListener('pointerdown',handlePointerDown);document.removeEventListener('focusin',handleFocusIn)}
  },[open,closeMenu])
  useEffect(()=>{
   if(!closing)return
   const timer=window.setTimeout(()=>{setRenderMenu(false);setClosing(false);setSearch('')},160)
   return()=>window.clearTimeout(timer)
  },[closing])
  useLayoutEffect(()=>{
   if(!open&&restoreTriggerFocus)triggerRef.current?.focus()
  },[open,restoreTriggerFocus])
  useLayoutEffect(()=>{
   if(!open)return
   const updatePosition=()=>{
    const trigger=triggerRef.current
    const menu=menuRef.current
    if(!trigger)return
    const rect=trigger.getBoundingClientRect()
    const spaceBelow=window.innerHeight-rect.bottom-12
    const spaceAbove=rect.top-12
    const desiredHeight=Math.min(320,Math.max(120,menu?.scrollHeight||64+filteredOptions.length*38))
    const above=spaceBelow<desiredHeight&&spaceAbove>spaceBelow
    const available=Math.max(96,above?spaceAbove:spaceBelow)
    const maxHeight=Math.max(96,Math.min(320,available-8))
    const visibleHeight=Math.min(desiredHeight,maxHeight)
    const top=above?Math.max(8,rect.top-visibleHeight-6):Math.min(rect.bottom+6,window.innerHeight-visibleHeight-8)
    const left=Math.max(8,Math.min(rect.left,window.innerWidth-rect.width-8))
    setPosition(current=>current&&current.top===top&&current.left===left&&current.width===rect.width&&current.maxHeight===maxHeight&&current.above===above?current:{top,left,width:rect.width,maxHeight,above})
   }
   updatePosition()
   window.addEventListener('resize',updatePosition)
   window.addEventListener('scroll',updatePosition,true)
   return()=>{window.removeEventListener('resize',updatePosition);window.removeEventListener('scroll',updatePosition,true)}
  },[open,filteredOptions.length])
  useLayoutEffect(()=>{
   if(open&&focusSearchOnOpen&&position)searchRef.current?.focus({preventScroll:true})
  },[open,focusSearchOnOpen,position])
  const handleTriggerKeyDown=(event:React.KeyboardEvent<HTMLButtonElement>)=>{
   if(event.key==='ArrowDown'||event.key==='ArrowUp'||event.key==='Enter'||event.key===' '){
    event.preventDefault()
    if(!open)openMenu(true)
    else searchRef.current?.focus()
   }else if(event.key==='Escape'&&open){
    event.preventDefault()
    event.stopPropagation()
    closeMenu(true)
   }
  }
  const handleSearchKeyDown=(event:React.KeyboardEvent<HTMLInputElement>)=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeMenu(true)}
   else if(event.key==='ArrowDown'){event.preventDefault();focusOption(activeIndex)}
   else if(event.key==='ArrowUp'){event.preventDefault();focusOption(activeIndex===0?filteredOptions.length-1:activeIndex-1)}
   else if(event.key==='Enter'&&filteredOptions.length){event.preventDefault();selectOption(filteredOptions[Math.min(activeIndex,filteredOptions.length-1)])}
  }
  const handleOptionKeyDown=(event:React.KeyboardEvent<HTMLButtonElement>,index:number)=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeMenu(true)}
   else if(event.key==='ArrowDown'){event.preventDefault();focusOption(index+1)}
   else if(event.key==='ArrowUp'){event.preventDefault();focusOption(index-1)}
   else if(event.key==='Home'){event.preventDefault();focusOption(0)}
   else if(event.key==='End'){event.preventDefault();focusOption(filteredOptions.length-1)}
   else if(event.key==='Enter'||event.key===' '){event.preventDefault();selectOption(filteredOptions[index])}
  }
  const selectedTitle=menuOptions.find(option=>option.id===value)?.title||'Select Category'
  return <div className="product-select-field" ref={rootRef}>
   <input type="hidden" name="category" value={value} disabled={disabled}/>
   <button ref={triggerRef} type="button" className="product-category-trigger" aria-labelledby={`${labelId} ${selectedValueId}`} aria-haspopup="listbox" aria-expanded={open} aria-controls={listboxId} disabled={disabled} onClick={()=>open?closeMenu(false):openMenu(false)} onKeyDown={handleTriggerKeyDown}>
    <span id={selectedValueId}>{selectedTitle}</span><ChevronDown aria-hidden="true"/>
   </button>
   {renderMenu&&position&&createPortal(
    <div ref={menuRef} className={`product-category-dropdown-menu${position.above?' is-above':''}${closing?' is-closing':''}`} style={{top:position.top,left:position.left,width:position.width,maxHeight:position.maxHeight}} data-modal-focus-portal={open?'true':undefined} aria-hidden={!open}>
     <label className="product-category-search"><Search aria-hidden="true"/><input ref={searchRef} type="search" role="searchbox" aria-label="Search categories" aria-controls={listboxId} placeholder="Search categories..." value={search} onChange={event=>{setSearch(event.target.value);setActiveIndex(0)}} onKeyDown={handleSearchKeyDown}/></label>
     <div id={listboxId} className="product-category-options" role="listbox" aria-labelledby={labelId}>
      {filteredOptions.length?filteredOptions.map((option,index)=><button key={option.id||'empty-category'} id={`${listboxId}-option-${index}`} data-category-option-index={index} type="button" role="option" aria-selected={option.id===value} tabIndex={index===activeIndex?0:-1} className={`product-category-option${option.id===value?' is-selected':''}`} onFocus={()=>setActiveIndex(index)} onKeyDown={event=>handleOptionKeyDown(event,index)} onClick={()=>selectOption(option)}>{option.title}{option.id===value&&<Check aria-hidden="true"/>}</button>):<span className="product-category-empty">No categories found</span>}
     </div>
    </div>,
    document.body
   )}
  </div>
 }
function ProductForm(){
 const {notify}=useAdminToasts()
 const {id}=useParams()
 const refreshProducts=useOutletContext<()=>void>()
 const categoryLabelId=useId()
 const [product,setProduct]=useState<any>(null)
 const [message,setMessage]=useState('')
 const [images,setImages]=useState<any[]>([])
 const [loading,setLoading]=useState(Boolean(id))
 const [saving,setSaving]=useState(false)
 const [uploading,setUploading]=useState(false)
 const [availableStock,setAvailableStock]=useState(0)
 const [stockAdjustment,setStockAdjustment]=useState('')
 const [stockAction,setStockAction]=useState<'add'|'remove'>('add')
 const [stockTouched,setStockTouched]=useState(false)
 const [stockUpdating,setStockUpdating]=useState(false)
 const [categoryOptions,setCategoryOptions]=useState<ProductCategoryOption[]>([])
 const [selectedCategory,setSelectedCategory]=useState('')
 const [categoryLoading,setCategoryLoading]=useState(true)
 const [categoryError,setCategoryError]=useState('')
 const uploadInProgress=useRef(false)
 const productSubmitInProgress=useRef(false)
 const stockUpdateInProgress=useRef(false)
 const formRef=useRef<HTMLFormElement>(null)
 const modalRef=useRef<HTMLElement>(null)
 const initialFormSnapshot=useRef<string|null>(null)
 const requestCloseRef=useRef<()=>void>(()=>{})
 const navigate=useNavigate()
 const readFormSnapshot=useCallback(()=>{
  const fields=Array.from(formRef.current?.elements||[]).flatMap(element=>{
   if(!(element instanceof HTMLInputElement||element instanceof HTMLSelectElement||element instanceof HTMLTextAreaElement)||!element.name||element.type==='file'||element.closest('.edit-stock-management'))return[]
   return[[element.name,element instanceof HTMLInputElement&&element.type==='checkbox'?element.checked:element.value]]
  })
  return JSON.stringify({fields,images:images.map(({key,url,alt,position,isMain,variants})=>({key,url,alt,position,isMain,variants}))})
 },[images])
 const requestClose=useCallback(()=>{
  if(saving||uploading)return
  if(initialFormSnapshot.current!==null&&readFormSnapshot()!==initialFormSnapshot.current&&!window.confirm('Discard unsaved product changes?'))return
  navigate('/admin/products')
 },[navigate,readFormSnapshot,saving,uploading])
 useLayoutEffect(()=>{requestCloseRef.current=requestClose},[requestClose])
 useLayoutEffect(()=>{
  if(!loading&&initialFormSnapshot.current===null)initialFormSnapshot.current=readFormSnapshot()
 },[loading,readFormSnapshot])
 useLayoutEffect(()=>{
  const previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null
  const previousOverflow=document.body.style.overflow
  document.body.style.overflow='hidden'
  const dialog=modalRef.current
  dialog?.focus({preventScroll:true})
  const handleEscape=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){
    if(document.querySelector('[data-modal-focus-portal="true"]'))return
    event.preventDefault()
    requestCloseRef.current()
   }
  }
  const handleTab=(event:KeyboardEvent)=>{
   if(event.key!=='Tab'||!dialog)return
   const selector='a[href],button:not([disabled]):not([tabindex="-1"]),input:not([type="hidden"]):not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'
   const portals=Array.from(document.querySelectorAll<HTMLElement>('[data-modal-focus-portal="true"]'))
   const focusable=[...Array.from(dialog.querySelectorAll<HTMLElement>(selector)),...portals.flatMap(portal=>Array.from(portal.querySelectorAll<HTMLElement>(selector)))].filter(element=>element.getClientRects().length>0)
   if(!focusable.length){event.preventDefault();return}
   const first=focusable[0]
   const last=focusable[focusable.length-1]
   const activeElement=document.activeElement
   const insideModal=dialog.contains(activeElement)||portals.some(portal=>portal.contains(activeElement))
   if(event.shiftKey&&(activeElement===first||activeElement===dialog||!insideModal)){event.preventDefault();last.focus()}
   else if(!event.shiftKey&&(activeElement===last||activeElement===dialog||!insideModal)){event.preventDefault();first.focus()}
  }
  dialog?.addEventListener('keydown',handleEscape)
  document.addEventListener('keydown',handleTab,true)
  return()=>{
   document.body.style.overflow=previousOverflow
   dialog?.removeEventListener('keydown',handleEscape)
   document.removeEventListener('keydown',handleTab,true)
   if(previousFocus?.isConnected)previousFocus.focus()
   else requestAnimationFrame(()=>document.querySelector<HTMLElement>('.products-page-heading a')?.focus())
  }
 },[])
 useEffect(()=>{
  let active=true
  fetch('/api/settings').then(response=>response.ok?response.json():Promise.reject(new Error('Unable to load product categories'))).then(data=>{
   if(!active)return
   setCategoryOptions(normalizeCategoryImages(data.categoryImages).map(category=>({id:category.id,title:category.title||category.id})))
  }).catch(error=>{
   if(!active)return
   console.error('Unable to load product categories',error)
   setCategoryError('Unable to load categories. Refresh the page to try again.')
  }).finally(()=>{if(active)setCategoryLoading(false)})
  return()=>{active=false}
 },[])
 useEffect(()=>{if(!id)return;adminFetch('/api/admin/products').then(r=>r.ok?r.json():[]).then((items:any[])=>{const found=items.find(item=>item._id===id);if(!found){setMessage('Product not found');return}setProduct(found);setSelectedCategory(typeof found.category==='string'?found.category:'');setAvailableStock(Number(found.stockQuantity)||0);const loadedImages=Array.isArray(found.images)?found.images.filter(Boolean).map((img:any)=>({...img,url:img.key?`/api/images/${img.key}`:img.url})):[];if(id&&loadedImages.length&&!loadedImages.some((image:any)=>image.isMain))loadedImages[0].isMain=true;setImages(loadedImages)}).catch(()=>setMessage('Unable to load product')).finally(()=>setLoading(false))},[id])
 const submit=async(e:FormEvent)=>{
  e.preventDefault()
  if(productSubmitInProgress.current)return
  if(uploadInProgress.current){setMessage('Wait for image uploads to finish before saving.');return}
  if(!images.some(image=>image?.url)){setMessage('Upload at least one product image before saving');return}
  productSubmitInProgress.current=true
  setSaving(true)
  const f=new FormData(e.currentTarget as HTMLFormElement)
  const productFields={name:f.get('name'),slug:f.get('slug'),sku:f.get('sku'),description:f.get('description'),price:Number(f.get('price')),originalPrice:Number(f.get('originalPrice')||0)||undefined,weightGrams:Number(f.get('weightGrams')),color:f.get('color'),category:f.get('category')||undefined,fabricDetails:f.get('fabricDetails'),careInstructions:f.get('careInstructions'),isFeatured:Boolean(product?.isFeatured),isActive:f.get('active')==='on',images}
  const body=id?productFields:{...productFields,stockQuantity:Number(f.get('stock'))}
  try{const r=await adminFetch(id?`/api/admin/products/${id}`:'/api/admin/products',{method:id?'PUT':'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});const result=await r.json().catch(()=>({}));if(!r.ok)throw new Error(result.error||'Unable to save product');notify('success',id?'Product changes saved.':'Product created.',id?'Product updated':'Product created');refreshProducts();navigate('/admin/products')}
  catch(error){notify('error',error instanceof Error?error.message:'Unable to save product.')}
  finally{productSubmitInProgress.current=false;setSaving(false)}
 }
 const parsedAdjustment=Number(stockAdjustment)
 const availableCategoryOptions=selectedCategory&&!categoryOptions.some(option=>option.id===selectedCategory)?[...categoryOptions,{id:selectedCategory,title:selectedCategory}]:categoryOptions
 const validAdjustment=/^[1-9]\d*$/.test(stockAdjustment.trim())&&Number.isSafeInteger(parsedAdjustment)
 const projectedStock=stockAction==='add'?availableStock+parsedAdjustment:availableStock-parsedAdjustment
 const stockValidationMessage=stockAdjustment.trim()===''?(stockTouched?'Enter a positive whole number.':''):!validAdjustment?'Enter a positive whole number.':stockAction==='remove'&&parsedAdjustment>availableStock?'Cannot remove more than the available stock.':''
 const updateStock=async()=>{
  setStockTouched(true)
  if(!id||stockUpdateInProgress.current||!validAdjustment||stockValidationMessage||!Number.isSafeInteger(projectedStock))return
  const actionLabel=stockAction==='add'?'Add':'Remove'
  if(!window.confirm(`Current stock: ${availableStock} pieces. ${actionLabel} ${parsedAdjustment} pieces? Updated stock: ${projectedStock} pieces.`))return
  stockUpdateInProgress.current=true
  setStockUpdating(true)
  try{
   const response=await adminFetch(`/api/admin/products/${id}/stock`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:stockAction,quantity:parsedAdjustment,expectedStock:availableStock})})
   const result=await response.json().catch(()=>({}))
   if(!response.ok){
    if(Number.isSafeInteger(result.currentStock))setAvailableStock(result.currentStock)
    throw new Error(result.error||'Unable to update stock')
   }
   if(!Number.isSafeInteger(result.stockQuantity)||result.stockQuantity<0)throw new Error('The server returned an invalid stock value')
   setAvailableStock(result.stockQuantity)
   setProduct((current:any)=>current?{...current,stockQuantity:result.stockQuantity}:current)
   setStockAdjustment('')
   setStockTouched(false)
   notify('success',`Stock updated successfully. Current stock: ${result.stockQuantity} pieces.`,'Stock updated')
  }catch(error){
   notify('error',error instanceof Error?error.message:'Unable to update stock.')
  }finally{
   stockUpdateInProgress.current=false
   setStockUpdating(false)
  }
 }
 const upload=async(files:File[])=>{
  if(!files.length||uploadInProgress.current)return
  uploadInProgress.current=true
  setUploading(true)
  setMessage('')
  const startPosition=images.length
  const pending=files.map((file,index)=>({file,id:crypto.randomUUID(),url:URL.createObjectURL(file),position:startPosition+index,isMain:startPosition+index===0}))
  setImages(old=>[...old,...pending.map(image=>({uploadId:image.id,url:image.url,alt:image.file.name,position:image.position,isMain:image.isMain}))])
  try{
   for(let index=0;index<pending.length;index++){
    const image=pending[index]
    try{
     const uploaded=await uploadAdminImage(image.file,true)
     setImages(old=>old.map(current=>current.uploadId===image.id?{...uploaded,position:image.position,isMain:image.isMain}:current))
    }catch(error){
     const remaining=pending.slice(index)
     setImages(old=>old.filter(current=>!remaining.some(item=>current.uploadId===item.id)))
     notify('error',error instanceof Error?error.message:'Unable to upload image.')
     break
    }finally{URL.revokeObjectURL(image.url)}
   }
  }finally{uploadInProgress.current=false;setUploading(false)}
 }
 const removeImage=(index:number)=>{
  setImages(old=>{
   const remaining=old.filter((_,imageIndex)=>imageIndex!==index)
   if(!id)return remaining
   return remaining.map((image,imageIndex)=>({...image,position:imageIndex,isMain:remaining.some(item=>item.isMain)?image.isMain:imageIndex===0}))
  })
 }
 return <div className="product-form-modal-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)requestClose()}}>
  <section ref={modalRef} className={`product-form-modal product-form-page${id?' edit-product-page':' add-product-page'}`} role="dialog" aria-modal="true" aria-labelledby="product-form-modal-title" tabIndex={-1}>
   <header className="product-form-modal-header">
    <div className="product-form-title"><span className="product-edit-heading-icon">{id?<Pencil aria-hidden="true"/>:<Package aria-hidden="true"/>}</span><div><h1 id="product-form-modal-title">{id?'Edit Product':'Add Product'}</h1><p>{id?'Update product information and inventory.':'Create a new boutique catalogue entry.'}</p></div></div>
    <button className="product-form-modal-close" type="button" aria-label="Close product form" disabled={saving||uploading} onClick={requestClose}><X aria-hidden="true"/></button>
   </header>
   {loading?<div className="product-form-modal-message" role="status">Loading product…</div>:id&&message&&!product?<div className="product-form-modal-message"><div className="admin-error" role="alert">{message}</div></div>:<form ref={formRef} className={`admin-form product-modal-form${id?'':' add-product-form'}`} onSubmit={submit}>
    <div className="product-form-modal-body">
   {message&&<div className="admin-error form-error"><span>{message}</span></div>}
   <div className="product-form-grid">
    <div className="product-form-main-column">
     <section className="admin-form-card product-information-card">
      <h2><span className="product-section-icon"><Package aria-hidden="true"/></span>Product Information</h2>
      <div className="admin-fields">
       <label className="full">Product Name<input name="name" defaultValue={product?.name||''} required placeholder="Enter product name"/></label>
       <label>SKU<input name="sku" defaultValue={product?.sku||''} required placeholder="NC-0001"/></label>
       <label>Slug<input name="slug" defaultValue={product?.slug||''} required placeholder="product-slug"/></label>
       <label>Saree Weight (grams)<span className="saree-weight-input-wrap"><input name="weightGrams" type="number" min="1" step="1" defaultValue={product?.weightGrams??''} required placeholder="Enter saree weight in grams"/><span className="saree-weight-input-suffix" aria-hidden="true">g</span></span></label>
       <div className="product-category-field"><span className="product-category-label" id={categoryLabelId}>Collection Category</span><ProductCategorySelect value={selectedCategory} labelId={categoryLabelId} options={availableCategoryOptions} disabled={categoryLoading||Boolean(categoryError)} onChange={setSelectedCategory}/>{categoryError&&<span className="product-category-error" role="alert">{categoryError}</span>}</div>
       <label>Colour<input name="color" defaultValue={product?.color||''} placeholder="Select colour"/></label>
       <label>Fabric Details<input name="fabricDetails" defaultValue={product?.fabricDetails||''} placeholder="Enter fabric details"/></label>
       <label>Care Instructions<input name="careInstructions" defaultValue={product?.careInstructions||''} placeholder="Enter care instructions"/></label>
       <ProductDescriptionEditor initialValue={product?.description||''}/>
      </div>
     </section>
     <section className={`admin-form-card product-images-card${id?' edit-product-images-card':''}`}>
      <h2><span className="product-section-icon"><ImagePlus aria-hidden="true"/></span>Product Images{Boolean(id)&&<span className="product-image-count">{images.length} {images.length===1?'Image':'Images'}</span>}</h2>
      <div className="uploader product-image-uploader" onDrop={event=>{event.preventDefault();void upload(Array.from(event.dataTransfer.files))}} onDragOver={event=>event.preventDefault()}>
       {id?<div className="image-preview-grid edit-product-image-grid">
        <label className="upload-dropzone product-upload-dropzone edit-image-upload-tile"><CloudUpload aria-hidden="true"/><strong>{uploading?'Uploading…':'Upload Images'}</strong><span>Drag &amp; drop or <b>browse</b></span><input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading} onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';void upload(files)}}/></label>
        {images.map((img,i)=><article key={img.uploadId||img.key||i}><div className="product-image-preview"><ProductImage src={img.url} srcSet={getProductImageSrcSet(img.variants)} sizes="(max-width: 700px) 30vw, 160px" alt={img.alt||product?.name||''}/>{(img.isMain||i===0)&&<span className="product-primary-image">Primary</span>}{img.uploadId&&<small role="status">Uploading…</small>}<button type="button" className="product-image-delete" aria-label={`Remove image ${i+1}`} title="Remove image" disabled={uploading} onClick={()=>removeImage(i)}><Trash2 aria-hidden="true"/></button></div><input value={img.alt||''} aria-label={`Image ${i+1} alt text`} onChange={event=>setImages(old=>old.map((image,n)=>n===i?{...image,alt:event.target.value}:image))}/></article>)}
       </div>:<>
        <label className="upload-dropzone product-upload-dropzone"><CloudUpload aria-hidden="true"/><strong>{uploading?'Uploading…':'Upload product images'}</strong><span>Drag and drop or <b>browse files</b></span><small>JPG, PNG or WebP <i>•</i> Up to 10 MB per image</small><input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading} onChange={event=>{const files=Array.from(event.currentTarget.files||[]);event.currentTarget.value='';void upload(files)}}/></label>
        <div className="image-preview-grid">{images.map((img,i)=><article key={img.uploadId||img.key||i}><div className="product-image-preview"><ProductImage src={img.url} srcSet={getProductImageSrcSet(img.variants)} sizes="(max-width: 700px) 30vw, 160px" alt={img.alt||product?.name||''}/>{img.isMain&&<span className="product-primary-image">Primary</span>}{img.uploadId&&<small role="status">Uploading…</small>}</div><input value={img.alt||''} aria-label="Image alt text" onChange={event=>setImages(old=>old.map((image,n)=>n===i?{...image,alt:event.target.value}:image))}/><button type="button" disabled={uploading} onClick={()=>removeImage(i)}><Trash2 aria-hidden="true"/>Remove</button></article>)}</div>
       </>}
      </div>
     </section>
    </div>
    <aside className="product-form-side-column">
     <section className="admin-form-card product-pricing-card">
      <h2><span className="product-section-icon"><CircleDollarSign aria-hidden="true"/></span>Pricing</h2>
      <div className="admin-fields product-price-fields">
       <label>{id?'Selling Price':'Price'} (₹)<span className="product-money-input"><span className="product-money-prefix">₹</span><input name="price" type="number" min="0" defaultValue={product?.price??''} required/></span></label>
       <label>Original Price (₹)<span className="product-money-input"><span className="product-money-prefix">₹</span><input name="originalPrice" type="number" min="0" defaultValue={product?.originalPrice??''}/></span></label>
      </div>
     </section>
     <section className="admin-form-card product-inventory-card">
      <h2><span className="product-section-icon"><PackageCheck aria-hidden="true"/></span>Inventory</h2>
      {id?<div className="edit-stock-management">
       <div className="edit-current-stock"><strong>Current Stock</strong><span><PackageCheck aria-hidden="true"/>{availableStock} {availableStock===1?'piece':'pieces'}</span></div>
       <div className="edit-stock-panel">
        <h3><Plus aria-hidden="true"/>Update Stock</h3>
        <div className="edit-stock-controls">
         <label className="edit-stock-input"><input type="number" min="1" step="1" inputMode="numeric" value={stockAdjustment} placeholder="Enter quantity" aria-label="Enter quantity" aria-invalid={Boolean(stockValidationMessage)} aria-describedby={stockValidationMessage?'edit-stock-validation':undefined} onChange={event=>{setStockAdjustment(event.target.value);setStockTouched(true)}} onBlur={()=>setStockTouched(true)}/></label>
         <div className="edit-stock-actions" role="group" aria-label="Stock adjustment type"><button type="button" aria-pressed={stockAction==='add'} className={stockAction==='add'?'selected':''} onClick={()=>setStockAction('add')}><Plus aria-hidden="true"/>Add</button><button type="button" aria-pressed={stockAction==='remove'} className={stockAction==='remove'?'selected':''} onClick={()=>setStockAction('remove')}><span aria-hidden="true">−</span>Remove</button></div>
        </div>
        {validAdjustment&&!stockValidationMessage&&Number.isSafeInteger(projectedStock)&&<p className="edit-stock-preview" aria-live="polite">{availableStock} {stockAction==='add'?'+':'−'} {parsedAdjustment} = {projectedStock} pieces</p>}
        {stockValidationMessage&&<p className="edit-stock-validation" id="edit-stock-validation" role="alert">{stockValidationMessage}</p>}
        <button type="button" className="edit-stock-submit" aria-busy={stockUpdating} disabled={!validAdjustment||Boolean(stockValidationMessage)||!Number.isSafeInteger(projectedStock)||stockUpdating} onClick={()=>void updateStock()}>{stockUpdating?<RefreshCw aria-hidden="true" className="spinning"/>:<RefreshCw aria-hidden="true"/>}{stockUpdating?'Updating…':'Update Stock'}</button>
       </div>
      </div>:<div className="admin-fields product-stock-fields"><label>Stock Quantity<input name="stock" type="number" min="0" defaultValue={product?.stockQuantity??''} required/></label></div>}
     </section>
     <section className="admin-form-card product-visibility-card">
      <h2><span className="product-section-icon"><Eye aria-hidden="true"/></span>Product Visibility</h2>
      <div className="product-visibility-options">
       <label className="product-visibility-toggle"><input type="checkbox" role="switch" name="active" defaultChecked={product?Boolean(product.isActive):true}/><span className="product-visibility-copy"><strong>Published</strong><small>Visible on the storefront</small></span><span className="product-toggle-switch" aria-hidden="true"/></label>
      </div>
     </section>
    </aside>
   </div>
    </div>
    <footer className="product-form-modal-footer"><button className="admin-secondary-button" type="button" disabled={saving||uploading} onClick={requestClose}>Cancel</button><button className="admin-primary-button" type="submit" disabled={saving||uploading}>{saving?(id?'Updating…':'Saving…'):<><Check aria-hidden="true"/>{id?'Update Product':'Save Product'}</>}</button></footer>
   </form>}
  </section>
 </div>
}
type AdminOrder={
 _id:string;orderNumber:string;displayOrderNumber?:string;createdAt?:string;updatedAt?:string
 customer?:{name?:string;phone?:string;email?:string;address?:string;landmark?:string;city?:string;district?:string;state?:string;pin?:string;billingAddress?:string}
 items?:Array<{productId?:string;name?:string;sku?:string;image?:string;quantity?:number;unitPrice?:number;originalUnitPrice?:number;total?:number}>
 subtotal?:number;discount?:number;discountAmount?:number;shippingFee?:number;total?:number
 paymentMethod?:string;paymentStatus?:string;orderStatus?:string
 deliveryPartner?:string
 shippingSnapshot?:{pinCode?:string;totalSarees?:number;totalWeightGrams?:number;billedWeightKg?:number;ratePerSareePaise?:number;ratePerKgPaise?:number;shippingChargePaise?:number;pricingMethod?:string}
 trackingNumber?:string;courierName?:string;adminNotes?:string
}
const ORDER_STATUSES=['Pending','Confirmed','Processing','Packed','Shipped','Delivered','Cancelled']
const orderDate=(value?:string)=>{if(!value)return 'Date not available';const date=new Date(value);return Number.isNaN(date.getTime())?'Date not available':new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short'}).format(date)}
const orderItemCount=(order:AdminOrder)=>Array.isArray(order.items)?order.items.reduce((sum,item)=>sum+Number(item.quantity||0),0):0
const orderStatusClass=(status?:string)=>`status-${(status||'pending').toLowerCase().replace(/[^a-z]+/g,'-')}`
const normalizeOrderFilterValue=(value:unknown)=>String(value??'').trim().toLowerCase()
const escapeInvoiceText=(value:unknown)=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]||char))
const amountInWords=(amount:number)=>{
 const smallNumbers=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen']
 const tens=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety']
 const numberWords=(value:number):string=>{
  if(value<20)return smallNumbers[value]
  if(value<100)return `${tens[Math.floor(value/10)]}${value%10?` ${smallNumbers[value%10]}`:''}`
  for(const [unit,name] of [[100000000000,'kharab'],[1000000000,'arab'],[10000000,'crore'],[100000,'lakh'],[1000,'thousand'],[100,'hundred']] as const){
   if(value>=unit)return `${numberWords(Math.floor(value/unit))} ${name}${value%unit?` ${numberWords(value%unit)}`:''}`
  }
  return 'zero'
 }
 const paiseTotal=Math.round(Math.abs(amount)*100)
 const rupees=Math.floor(paiseTotal/100)
 const paise=paiseTotal%100
 const sign=amount<0?'minus ':''
 return `${sign}${numberWords(rupees)} ${rupees===1?'Rupee':'Rupees'}${paise?` and ${numberWords(paise)} ${paise===1?'Paisa':'Paise'}`:''} Only`
}
type InvoiceStoreSettings={storeName?:string;address?:string;supportPhone?:string;whatsappNumber?:string;contactEmail?:string}
const invoiceMarkup=(order:AdminOrder,settings:InvoiceStoreSettings)=>{
 const customer=order.customer||{}
 const items=Array.isArray(order.items)?order.items:[]
 const lines=items.map((item,index)=>`<tr><td class="serial">${index+1}</td><td>${escapeInvoiceText(item.name||'Product')}</td><td>${escapeInvoiceText(item.sku||'—')}</td><td class="number">${Number(item.quantity||0)}</td><td class="number">${formatShippingINR(Number(item.unitPrice||0))}</td><td class="number">${formatShippingINR(Number(item.total??Number(item.unitPrice||0)*Number(item.quantity||0)))}</td></tr>`).join('')
 const address=[customer.address,customer.landmark,customer.city,customer.district,customer.state,customer.pin].filter(value=>typeof value==='string'&&value.trim()).join(', ')
 const billToAddress=customer.billingAddress?.trim()||address
 const shipping=order.shippingSnapshot
 const shippingDetails=[shipping?.pinCode?`PIN ${shipping.pinCode}`:'',shipping?.totalSarees?`${shipping.totalSarees} ${shipping.totalSarees===1?'saree':'sarees'}`:'',shipping?.totalWeightGrams?`${(shipping.totalWeightGrams/1000).toLocaleString('en-IN')} kg shipment`:'',shipping?.billedWeightKg?`${shipping.billedWeightKg} kg billed`:'',shipping?.ratePerKgPaise!==undefined?`${formatShippingINR(shipping.ratePerKgPaise/100)}/kg`:shipping?.ratePerSareePaise!==undefined?`${formatShippingINR(shipping.ratePerSareePaise/100)} per saree`:''].filter(Boolean).map(escapeInvoiceText).join(' · ')
 const displayNumber=escapeInvoiceText(getOrderDisplayNumber(order))
 const businessName=escapeInvoiceText(settings.storeName?.trim()||'NILA COLLECTIONZ')
 const businessAddress=escapeInvoiceText(settings.address?.trim())
 const businessPhone=escapeInvoiceText(settings.supportPhone?.trim())
 const businessWhatsapp=escapeInvoiceText(settings.whatsappNumber?.trim())
 const businessEmail=escapeInvoiceText(settings.contactEmail?.trim())
 const senderContact=[businessPhone?`Phone: ${businessPhone}`:'',businessWhatsapp?`WhatsApp: ${businessWhatsapp}`:'',businessEmail?`Email: ${businessEmail}`:''].filter(Boolean).join('<br>')
 const emptyItems=items.length?'':`<tr><td colspan="6" class="empty-items">No product items recorded.</td></tr>`
 return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Invoice ${displayNumber}</title>
<style>
@page{size:A4 portrait;margin:12mm}
*{box-sizing:border-box;font-family:"Times New Roman",Times,serif}
html,body{margin:0;min-height:100%;background:#fff;color:#111;font-size:11pt;line-height:1.25}
body{padding:10mm 12px}
.print-tip{margin:0 auto 8px;max-width:186mm;color:#51473f;font-size:10pt}
.invoice{width:100%;max-width:186mm;margin:0 auto}
.invoice-header{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:8mm;border-bottom:1px solid #776556;padding-bottom:5mm}
.brand-name{margin:0;font-size:21pt;letter-spacing:.04em;text-transform:uppercase}
.brand-website{margin:2mm 0 0;font-size:10pt}
.invoice-heading{text-align:right}
.invoice-heading h1{margin:0 0 2mm;font-size:23pt;letter-spacing:.03em}
.invoice-heading p{margin:1mm 0}
.section-label{margin:0 0 2mm;font-size:11pt;font-weight:bold;letter-spacing:.04em}
.address-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7mm;margin:6mm 0}
.address-block,.details-block{min-width:0;border:1px solid #9a8878;padding:3.5mm}
.address-block p,.details-block p{margin:1mm 0;overflow-wrap:anywhere}
.address-block .address-lines{white-space:pre-line}
.detail-emphasis{font-weight:bold}
.product-table,.totals-table{width:100%;border-collapse:collapse;table-layout:fixed}
.product-table{margin-top:5mm}
.product-table th,.product-table td,.totals-table th,.totals-table td{border:1px solid #75695f;padding:2.5mm 2mm;vertical-align:top;overflow-wrap:anywhere}
.product-table th{background:#eee5dd;text-align:left;font-weight:bold}
.product-table td.number,.product-table th.number{text-align:right;white-space:nowrap}
.product-table td.serial,.product-table th.serial{text-align:center}
.product-table .col-serial{width:8%}.product-table .col-description{width:31%}.product-table .col-sku{width:17%}.product-table .col-quantity{width:10%}.product-table .col-unit{width:17%}.product-table .col-amount{width:17%}
.empty-items{text-align:center}
.bottom-section{display:grid;grid-template-columns:minmax(0,1fr) 68mm;align-items:start;gap:7mm;margin-top:6mm}
.details-block{break-inside:avoid;page-break-inside:avoid}
.detail-row{display:grid;grid-template-columns:32mm minmax(0,1fr);gap:2mm;margin:1.5mm 0}
.detail-row dt{font-weight:bold}.detail-row dd{margin:0;overflow-wrap:anywhere}
.totals-table{break-inside:avoid;page-break-inside:avoid}
.totals-table th{text-align:left;background:#f5f0eb;font-weight:normal}
.totals-table td{text-align:right}
.totals-table .grand-total th,.totals-table .grand-total td{font-weight:bold;border-top:1.5px solid #111}
.amount-words{margin:4mm 0 0;border:1px solid #9a8878;padding:3mm}
.amount-words strong{display:block;margin-bottom:1mm}
.invoice-footer{margin-top:8mm;border-top:1px solid #9a8878;padding-top:3mm;text-align:center}
.invoice-footer p{margin:1mm 0}
.print-tip a,.brand-website a,.invoice-footer a{color:inherit;text-decoration:none}
@media screen and (max-width:640px){body{padding:12px}.invoice-header{gap:4mm}.brand-name{font-size:17pt}.invoice-heading h1{font-size:19pt}.address-grid,.bottom-section{grid-template-columns:1fr}.bottom-section{gap:4mm}.detail-row{grid-template-columns:28mm minmax(0,1fr)}.product-table th,.product-table td{padding:1.5mm 1mm;font-size:9pt}}
@media print{
 html,body{width:100%;min-height:0;background:#fff}
 body{padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
 .print-tip{display:none}
 .invoice{width:100%;max-width:none;margin:0}
 .product-table thead{display:table-header-group}
 .product-table tr{break-inside:avoid;page-break-inside:avoid}
 .address-grid,.bottom-section,.invoice-footer{break-inside:avoid;page-break-inside:avoid}
 .product-table th{background:#eee5dd!important;color:#111!important}
}
</style>
</head>
<body>
<p class="print-tip">For a clean printout, turn off browser headers and footers in print settings.</p>
<main class="invoice">
 <header class="invoice-header">
  <div><p class="brand-name">${businessName}</p><p class="brand-website"><a href="https://www.nilacollectionz.in">www.nilacollectionz.in</a></p></div>
  <div class="invoice-heading"><h1>INVOICE</h1><p><strong>Invoice No.:</strong> ${displayNumber}</p><p><strong>Order Date:</strong> ${escapeInvoiceText(orderDate(order.createdAt))}</p></div>
 </header>
 <section class="address-grid" aria-label="Business and customer addresses">
  <div class="address-block"><h2 class="section-label">FROM</h2><p class="detail-emphasis">${businessName}</p>${businessAddress?`<p class="address-lines">${businessAddress}</p>`:''}${senderContact?`<p>${senderContact}</p>`:''}</div>
  <div class="address-block"><h2 class="section-label">BILL TO</h2><p class="detail-emphasis">${escapeInvoiceText(customer.name||'Customer')}</p>${customer.phone?`<p>Mobile: ${escapeInvoiceText(customer.phone)}</p>`:''}${customer.email?`<p>Email: ${escapeInvoiceText(customer.email)}</p>`:''}${billToAddress?`<p class="address-lines">${escapeInvoiceText(billToAddress)}</p>`:''}</div>
 </section>
 <table class="product-table" aria-label="Invoice products">
  <colgroup><col class="col-serial"><col class="col-description"><col class="col-sku"><col class="col-quantity"><col class="col-unit"><col class="col-amount"></colgroup>
  <thead><tr><th class="serial">S.No.</th><th>Product Description</th><th>SKU</th><th class="number">Quantity</th><th class="number">Unit Price</th><th class="number">Amount</th></tr></thead>
  <tbody>${lines}${emptyItems}</tbody>
 </table>
 <section class="bottom-section">
  <div class="details-block">
   <h2 class="section-label">ORDER DETAILS</h2>
   <dl class="detail-row"><dt>Courier</dt><dd>${escapeInvoiceText(order.courierName||order.deliveryPartner||'Not recorded')}</dd></dl>
   ${shippingDetails?`<dl class="detail-row"><dt>Shipment</dt><dd>${shippingDetails}</dd></dl>`:''}
   ${order.trackingNumber?`<dl class="detail-row"><dt>Tracking No.</dt><dd>${escapeInvoiceText(order.trackingNumber)}</dd></dl>`:''}
   <dl class="detail-row"><dt>Payment Method</dt><dd>${escapeInvoiceText(order.paymentMethod||'Not recorded')}</dd></dl>
   <dl class="detail-row"><dt>Payment Status</dt><dd>${escapeInvoiceText(order.paymentStatus||'Not recorded')}</dd></dl>
   ${order.adminNotes?.trim()?`<dl class="detail-row"><dt>Notes</dt><dd>${escapeInvoiceText(order.adminNotes)}</dd></dl>`:''}
  </div>
  <div>
   <table class="totals-table" aria-label="Invoice totals"><tbody>
    <tr><th>Subtotal</th><td>${formatShippingINR(Number(order.subtotal||0))}</td></tr>
    <tr><th>Shipping Charges</th><td>${formatShippingINR(Number(order.shippingFee||0))}</td></tr>
    <tr class="grand-total"><th>Grand Total</th><td>${formatShippingINR(Number(order.total||0))}</td></tr>
   </tbody></table>
   <p class="amount-words"><strong>Amount in Words</strong>${escapeInvoiceText(amountInWords(Number(order.total||0)))}</p>
  </div>
 </section>
 <footer class="invoice-footer"><p>Thank you for shopping with Nila Collectionz.</p><p><a href="https://www.nilacollectionz.in">www.nilacollectionz.in</a></p></footer>
</main>
</body>
</html>`
}
function Orders(){
 const {notify}=useAdminToasts()
 const [orders,setOrders]=useState<AdminOrder[]>([])
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [activeOrdersTab,setActiveOrdersTab]=useState<'orders'|'shipping-labels'>('orders')
 const [searchParams,setSearchParams]=useSearchParams()
 const search=searchParams.get('search')||''
 const setSearch=(value:string)=>setSearchParams(current=>{const next=new URLSearchParams(current);if(value)next.set('search',value);else next.delete('search');return next},{replace:true})
 const [statusFilter,setStatusFilter]=useState('all')
 const [paymentFilter,setPaymentFilter]=useState('all')
 const [fromDate,setFromDate]=useState('')
 const [toDate,setToDate]=useState('')
 const [sort,setSort]=useState('newest')
 const [page,setPage]=useState(1)
 const [statusTarget,setStatusTarget]=useState<AdminOrder|null>(null)
 const [nextStatus,setNextStatus]=useState('Pending')
 const [updatingOrder,setUpdatingOrder]=useState('')
 const [actionMenu,setActionMenu]=useState<{order:AdminOrder;anchor:{top:number;bottom:number;right:number}}|null>(null)
 const [actionMenuPosition,setActionMenuPosition]=useState<{top:number;left:number}|null>(null)
 const actionMenuRef=useRef<HTMLDivElement>(null)
 const actionAnchorRef=useRef<HTMLButtonElement>(null)
 const pageSize=10
 const fetchOrders=useCallback(async()=>{const response=await adminFetch('/api/admin/orders');const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Unable to load orders');return (Array.isArray(data)?data:[]) as AdminOrder[]},[])
 const load=()=>{setLoading(true);setError('');void fetchOrders().then(setOrders).catch(reason=>setError(reason instanceof Error?reason.message:'Unable to load orders')).finally(()=>setLoading(false))}
 useEffect(()=>{let active=true;void fetchOrders().then(data=>{if(active)setOrders(data)}).catch(reason=>{if(active)setError(reason instanceof Error?reason.message:'Unable to load orders')}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[fetchOrders])
 const filteredOrders=useMemo(()=>{
  const term=normalizeOrderFilterValue(search)
  return orders.filter(order=>{
   const customer=order.customer||{}
   const itemSearch=Array.isArray(order.items)?order.items.map(item=>`${item.name||''} ${item.sku||''}`).join(' '):''
   const searchableText=normalizeOrderFilterValue(`${getOrderDisplayNumber(order)} ${order.orderNumber||order._id||''} ${customer.name||''} ${customer.phone||''} ${customer.email||''} ${itemSearch}`)
   const matchesSearch=!term||searchableText.includes(term)
   const matchesStatus=statusFilter==='all'||normalizeOrderFilterValue(order.orderStatus||'Pending')===statusFilter
   const matchesPayment=paymentFilter==='all'||normalizeOrderFilterValue(order.paymentStatus||'Not recorded')===paymentFilter
    const dateKey=getDateKeyInIst(order.createdAt||'')
    const matchesFrom=!fromDate||Boolean(dateKey)&&dateKey>=fromDate
    const matchesTo=!toDate||Boolean(dateKey)&&dateKey<=toDate
   return matchesSearch&&matchesStatus&&matchesPayment&&matchesFrom&&matchesTo
  }).sort((a,b)=>{
  if(sort==='oldest')return new Date(a.createdAt||0).getTime()-new Date(b.createdAt||0).getTime()
  if(sort==='amount-high')return Number(b.total||0)-Number(a.total||0)
  if(sort==='amount-low')return Number(a.total||0)-Number(b.total||0)
  return new Date(b.createdAt||0).getTime()-new Date(a.createdAt||0).getTime()
  })
 },[orders,search,statusFilter,paymentFilter,fromDate,toDate,sort])
 const pageCount=Math.max(1,Math.ceil(filteredOrders.length/pageSize))
 const currentPage=Math.min(page,pageCount)
 const pageOrders=filteredOrders.slice((currentPage-1)*pageSize,currentPage*pageSize)
 useLayoutEffect(()=>{
  if(!actionMenu||!actionMenuRef.current)return
  const {height,width}=actionMenuRef.current.getBoundingClientRect()
  const top=window.innerHeight-actionMenu.anchor.bottom>=height+8?actionMenu.anchor.bottom+4:Math.max(8,actionMenu.anchor.top-height-4)
  const left=Math.max(8,Math.min(actionMenu.anchor.right-width,window.innerWidth-width-8))
  setActionMenuPosition({top,left})
 },[actionMenu])
 useEffect(()=>{
  if(!actionMenu)return
  const closeMenu=(event:Event)=>{
   if(event.type==='keydown'&&(event as KeyboardEvent).key!=='Escape')return
   if(event.type==='pointerdown'){
    const target=event.target
    if(target instanceof Node&&(actionMenuRef.current?.contains(target)||actionAnchorRef.current?.contains(target)))return
   }
   setActionMenu(null)
  }
  document.addEventListener('pointerdown',closeMenu)
  document.addEventListener('keydown',closeMenu)
  window.addEventListener('resize',closeMenu)
  window.addEventListener('scroll',closeMenu,true)
  return()=>{document.removeEventListener('pointerdown',closeMenu);document.removeEventListener('keydown',closeMenu);window.removeEventListener('resize',closeMenu);window.removeEventListener('scroll',closeMenu,true)}
 },[actionMenu])
 const countStatus=(value:string)=>orders.filter(order=>(order.orderStatus||'Pending').toLowerCase()===value.toLowerCase()).length
 const clearFilters=()=>{setSearch('');setStatusFilter('all');setPaymentFilter('all');setFromDate('');setToDate('');setSort('newest');setPage(1)}
 const downloadBlob=(blob:Blob,filename:string)=>{
  const url=URL.createObjectURL(blob)
  const anchor=document.createElement('a')
  anchor.href=url;anchor.download=filename;anchor.style.display='none'
  document.body.append(anchor);anchor.click();anchor.remove()
  window.setTimeout(()=>URL.revokeObjectURL(url),1000)
 }
 const updateStatus=async(order:AdminOrder,newStatus:string)=>{
  const orderKey=order.orderNumber||order._id
  setUpdatingOrder(orderKey);setError('')
  try{
   const response=await adminFetch(`/api/admin/orders/${encodeURIComponent(orderKey)}`,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({orderStatus:newStatus,trackingNumber:order.trackingNumber||'',courierName:order.courierName||'',adminNotes:order.adminNotes||''})})
   const data=await response.json().catch(()=>({}))
   if(!response.ok)throw new Error(data.error||'Unable to update order status')
   const updated=(data.order||data) as AdminOrder
   setOrders(current=>current.map(item=>item._id===order._id?{...item,...updated}:item))
   notify('success',`${getOrderDisplayNumber(order)} status updated to ${newStatus}.`,'Order updated')
   setStatusTarget(null)
  }catch(reason){notify('error',reason instanceof Error?reason.message:'Unable to update order status.')}
  finally{setUpdatingOrder('')}
 }
 const invoiceAction=async(order:AdminOrder,mode:'print'|'download')=>{
  const invoiceWindow=mode==='print'?window.open('','_blank','width=900,height=700'):null
  if(mode==='print'&&!invoiceWindow){notify('warning','Allow pop-ups to print this invoice.');return}
  if(invoiceWindow){invoiceWindow.document.open();invoiceWindow.document.write('<!doctype html><html><head><title>Preparing invoice</title></head><body>Preparing invoice…</body></html>');invoiceWindow.document.close()}
  try{
   const response=await fetch('/api/settings',{cache:'no-store'})
   const settings=await response.json().catch(()=>null) as (InvoiceStoreSettings&{error?:string})|null
   if(!response.ok||!settings)throw new Error(settings?.error||'Unable to load business details for the invoice.')
   const html=invoiceMarkup(order,settings)
   if(mode==='download'){downloadBlob(new Blob([html],{type:'text/html;charset=utf-8'}),`${getOrderDisplayNumber(order)}-invoice.html`);return}
   if(!invoiceWindow||invoiceWindow.closed)return
   invoiceWindow.document.open();invoiceWindow.document.write(html);invoiceWindow.document.close()
   window.setTimeout(()=>{if(!invoiceWindow.closed){invoiceWindow.focus();invoiceWindow.print()}},250)
  }catch(error){
   invoiceWindow?.close()
   notify('error',error instanceof Error?error.message:'Unable to prepare the invoice.')
  }
 }
 const contactCustomer=(order:AdminOrder)=>{
  const digits=(order.customer?.phone||'').replace(/\D/g,'')
  if(!digits)return
  const phone=digits.length===10?`91${digits}`:digits
  const text=encodeURIComponent(`Hello ${order.customer?.name||''}, I’m contacting you about order ${getOrderDisplayNumber(order)}.`)
  window.open(`https://wa.me/${phone}?text=${text}`,'_blank','noopener,noreferrer')
 }
 const cancelOrder=(order:AdminOrder)=>{
  if(window.confirm(`Cancel order ${getOrderDisplayNumber(order)}? This will update its order status.`))void updateStatus(order,'Cancelled')
 }
 const renderActions=(order:AdminOrder)=>{const displayNumber=getOrderDisplayNumber(order);const isOpen=actionMenu?.order._id===order._id;return <div className="orders-action-menu"><button type="button" className="orders-action-trigger" aria-label={`Actions for order ${displayNumber}`} aria-expanded={isOpen} onClick={event=>{if(isOpen){setActionMenu(null);return}const rect=event.currentTarget.getBoundingClientRect();actionAnchorRef.current=event.currentTarget;setActionMenuPosition(null);setActionMenu({order,anchor:{top:rect.top,bottom:rect.bottom,right:rect.right}})}}><MoreHorizontal/></button></div>}
 const resetPage=(setter:(value:string)=>void,value:string)=>{setter(value);setPage(1)}
 const stats:Array<{label:string;value:string|number;icon:ReactNode;tone:string}>=[
  {label:'Total Orders',value:orders.length,icon:<ShoppingBag/>,tone:'brown'},
  {label:'Pending Orders',value:countStatus('Pending'),icon:<Clock3/>,tone:'amber'},
  {label:'Confirmed Orders',value:countStatus('Confirmed'),icon:<BadgeCheck/>,tone:'blue'},
  {label:'Shipped Orders',value:countStatus('Shipped'),icon:<Truck/>,tone:'teal'},
  {label:'Delivered Orders',value:countStatus('Delivered'),icon:<PackageCheck/>,tone:'green'}
 ]
 const hasFilters=Boolean(search||statusFilter!=='all'||paymentFilter!=='all'||fromDate||toDate||sort!=='newest')
 return <>
  {error&&<div className="admin-error"><span>{error}</span><button type="button" onClick={load}>Try again</button></div>}
  <nav className="orders-module-tabs" role="tablist" aria-label="Orders management sections">
   <button type="button" role="tab" aria-selected={activeOrdersTab==='orders'} className={activeOrdersTab==='orders'?'active':''} onClick={()=>{setActionMenu(null);setActiveOrdersTab('orders')}}>All Orders</button>
   <button type="button" role="tab" aria-selected={activeOrdersTab==='shipping-labels'} className={activeOrdersTab==='shipping-labels'?'active':''} onClick={()=>{setActionMenu(null);setActiveOrdersTab('shipping-labels')}}><Printer aria-hidden="true"/>Shipping Labels</button>
  </nav>
  <div className="orders-tab-panel" hidden={activeOrdersTab!=='orders'}>
  <section className="orders-stat-grid" aria-label="Order statistics">{stats.map(stat=><article className="orders-stat-card" key={stat.label}><span className={`orders-stat-icon ${stat.tone}`}>{stat.icon}</span><div><small>{stat.label}</small><strong>{loading?<i className="orders-stat-placeholder"/>:stat.value}</strong></div></article>)}</section>
  <section className="orders-panel">
   <div className="orders-panel-heading"><div className="orders-panel-heading-icon"><ShoppingBag/></div><div><h2>All Orders</h2><p>{loading?'Loading orders…':`Showing ${filteredOrders.length?((currentPage-1)*pageSize)+1:0}–${Math.min(currentPage*pageSize,filteredOrders.length)} of ${filteredOrders.length} filtered orders`}</p></div></div>
   <div className="orders-filters">
    <div className="orders-control orders-search orders-search-field"><Search aria-hidden="true"/><input id="orders-search" aria-label="Search orders" value={search} onChange={event=>{setSearch(event.target.value);setPage(1)}} placeholder="Search orders..."/></div>
    <AdminFilterDatePicker className="orders-control orders-date-control orders-date-field" value={fromDate} label="From Date" maxDate={toDate||undefined} onChange={value=>resetPage(setFromDate,value)}/>
    <AdminFilterDatePicker className="orders-control orders-date-control orders-date-field" value={toDate} label="To Date" minDate={fromDate||undefined} onChange={value=>resetPage(setToDate,value)}/>
    <AdminFilterDropdown className="orders-control orders-select-control orders-select-field" ariaLabel="Order Status" value={statusFilter} options={[{value:'all',label:'All statuses'},...ORDER_STATUSES.map(value=>({value:value.toLowerCase(),label:value}))]} onChange={value=>resetPage(setStatusFilter,value)} icon={<PackageCheck aria-hidden="true"/>}/>
    <AdminFilterDropdown className="orders-control orders-select-control orders-select-field orders-payment-field" ariaLabel="Payment Status" value={paymentFilter} options={[{value:'all',label:'All payment statuses'},...Array.from(new Set(orders.map(order=>order.paymentStatus).filter((value):value is string=>Boolean(value)))).sort().map(value=>({value:value.toLowerCase(),label:value}))]} onChange={value=>resetPage(setPaymentFilter,value)} icon={<CircleDollarSign aria-hidden="true"/>}/>
    <AdminFilterDropdown className="orders-control orders-select-control orders-select-field orders-sort-field" ariaLabel="Sort By" value={sort} options={[{value:'newest',label:'Newest first'},{value:'oldest',label:'Oldest first'},{value:'amount-high',label:'Amount: high to low'},{value:'amount-low',label:'Amount: low to high'}]} onChange={value=>resetPage(setSort,value)} icon={<ArrowUpDown className="orders-sort-icon" aria-hidden="true"/>}/>
    <button type="button" className="orders-reset-filters" onClick={clearFilters} disabled={!hasFilters}><FilterX aria-hidden="true"/> Reset Filters</button>
   </div>
   {loading?<div className="orders-table-skeleton" aria-label="Loading orders"><span/><span/><span/><span/></div>:filteredOrders.length===0?<div className="orders-empty"><ShoppingBag/><h3>{orders.length?'No orders match these filters':'No orders yet'}</h3><p>{orders.length?'Try changing or clearing the filters. Orders will appear here when customers place them.':'Orders will appear here when customers place them.'}</p>{orders.length>0&&<button type="button" className="admin-secondary-button" onClick={clearFilters}>Clear filters</button>}</div>:<>
    <div className="orders-table-scroll"><table className="orders-table"><thead><tr><th>Order ID</th><th>Customer</th><th>Order Date</th><th>Items</th><th className="orders-amount-heading">Order Amount</th><th>Payment</th><th>Status</th><th>Actions</th></tr></thead><tbody>{pageOrders.map(order=>{const name=order.customer?.name||'Customer';const initial=name.trim().charAt(0).toUpperCase();const displayNumber=getOrderDisplayNumber(order);const reference=order.orderNumber||order._id;return <tr key={order._id||reference}><td><Link className="orders-order-id" to={`/admin/orders/${encodeURIComponent(reference)}`}>{displayNumber}</Link></td><td><div className="orders-customer-cell"><span className="orders-customer-avatar">{initial}</span><div className="orders-customer-info"><strong className="orders-customer-name">{name}</strong><small>{order.customer?.phone||order.customer?.email||'Contact not recorded'}</small></div></div></td><td><span className="orders-date"><CalendarDays/> {orderDate(order.createdAt)}</span></td><td>{orderItemCount(order)}</td><td><strong>{formatINR(Number(order.total||0))}</strong></td><td><span className={`orders-payment-badge ${orderStatusClass(order.paymentStatus)}`}>{order.paymentStatus||'Not recorded'}</span></td><td><span className={`orders-status-badge ${orderStatusClass(order.orderStatus)}`}>{order.orderStatus||'Pending'}</span></td><td>{renderActions(order)}</td></tr>})}</tbody></table></div>
    <div className="orders-mobile-list">{pageOrders.map(order=>{const displayNumber=getOrderDisplayNumber(order);const reference=order.orderNumber||order._id;return <article className="orders-mobile-card" key={order._id||reference}><div className="orders-mobile-card-top"><div><Link className="orders-order-id" to={`/admin/orders/${encodeURIComponent(reference)}`}>{displayNumber}</Link><small>{orderDate(order.createdAt)}</small></div>{renderActions(order)}</div><strong className="orders-mobile-customer">{order.customer?.name||'Customer'}</strong><small>{order.customer?.phone||order.customer?.email||'Contact not recorded'}</small><div className="orders-mobile-meta"><span>{orderItemCount(order)} items</span><strong>{formatINR(Number(order.total||0))}</strong></div><div className="orders-mobile-badges"><span className={`orders-payment-badge ${orderStatusClass(order.paymentStatus)}`}>{order.paymentStatus||'Not recorded'}</span><span className={`orders-status-badge ${orderStatusClass(order.orderStatus)}`}>{order.orderStatus||'Pending'}</span></div></article>})}</div>
    <div className="orders-pagination"><span>Showing {filteredOrders.length?((currentPage-1)*pageSize)+1:0}–{Math.min(currentPage*pageSize,filteredOrders.length)} of {filteredOrders.length} orders</span><div><button type="button" aria-label="Previous page" disabled={currentPage<=1} onClick={()=>setPage(value=>Math.max(1,value-1))}><ChevronLeft/></button><button type="button" className="orders-current-page" aria-current="page">{currentPage}</button><button type="button" aria-label="Next page" disabled={currentPage>=pageCount} onClick={()=>setPage(value=>Math.min(pageCount,value+1))}><ChevronRight/></button></div></div>
   </>}
  </section>
  {actionMenu&&createPortal(<div ref={actionMenuRef} className="orders-action-popover" style={{position:'fixed',top:actionMenuPosition?.top??0,left:actionMenuPosition?.left??0,right:'auto',zIndex:1000,visibility:actionMenuPosition?'visible':'hidden'}}><Link to={`/admin/orders/${encodeURIComponent(actionMenu.order.orderNumber||actionMenu.order._id)}`} onClick={()=>setActionMenu(null)}><Eye/>View Order Details</Link><button type="button" onClick={()=>{setStatusTarget(actionMenu.order);setNextStatus(actionMenu.order.orderStatus||'Pending');setActionMenu(null)}}><RefreshCw/>Update Order Status</button><button type="button" onClick={()=>{invoiceAction(actionMenu.order,'print');setActionMenu(null)}}><Printer/>Print Invoice</button><button type="button" onClick={()=>{invoiceAction(actionMenu.order,'download');setActionMenu(null)}}><Download/>Download Invoice</button><button type="button" disabled={!actionMenu.order.customer?.phone} onClick={()=>{contactCustomer(actionMenu.order);setActionMenu(null)}}><Phone/>Contact Customer</button><button type="button" className="cancel-action" disabled={actionMenu.order.orderStatus==='Cancelled'} onClick={()=>{cancelOrder(actionMenu.order);setActionMenu(null)}}><X/>Cancel Order</button></div>,document.body)}
  {statusTarget&&<div className="admin-modal-backdrop orders-status-backdrop" role="presentation"><form className="admin-modal orders-status-modal" role="dialog" aria-modal="true" aria-labelledby="orders-status-title" onSubmit={event=>{event.preventDefault();void updateStatus(statusTarget,nextStatus)}}><div className="admin-modal-icon"><RefreshCw/></div><h2 id="orders-status-title">Update order status</h2><p>Choose a new status for <strong>{getOrderDisplayNumber(statusTarget)}</strong>.</p><label>Order status<select value={nextStatus} onChange={event=>setNextStatus(event.target.value)}>{ORDER_STATUSES.map(value=><option key={value}>{value}</option>)}</select></label><div><button type="button" className="admin-secondary-button" onClick={()=>setStatusTarget(null)}>Cancel</button><button type="submit" className="admin-primary-button" disabled={Boolean(updatingOrder)}>{updatingOrder?'Saving…':'Save status'}</button></div></form></div>}
  </div>
  <div className="orders-tab-panel" hidden={activeOrdersTab!=='shipping-labels'}><ShippingLabelsManager active={activeOrdersTab==='shipping-labels'}/></div>
 </>
}
function OrderDetail(){
 const {notify}=useAdminToasts()
 const {id}=useParams<{id:string}>()
 const [order,setOrder]=useState<AdminOrder|null>(null)
 const [loadedId,setLoadedId]=useState('')
 const [status,setStatus]=useState('Pending')
 const [trackingNumber,setTrackingNumber]=useState('')
 const [courierName,setCourierName]=useState('')
 const [adminNotes,setAdminNotes]=useState('')
 const [loading,setLoading]=useState(true)
 const [saving,setSaving]=useState(false)
 const [error,setError]=useState('')
 const [copiedId,setCopiedId]=useState(false)
 const [recoveryLink,setRecoveryLink]=useState('')
 const fetchOrder=useCallback(async()=>{if(!id)throw new Error('Order reference is missing.');const response=await adminFetch(`/api/admin/orders/${encodeURIComponent(id)}`);const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||`Unable to load order (${response.status})`);return data as AdminOrder},[id])
 const applyOrder=(data:AdminOrder)=>{setOrder(data);setStatus(data.orderStatus||'Pending');setTrackingNumber(data.trackingNumber||'');setCourierName(data.courierName||data.deliveryPartner||'');setAdminNotes(data.adminNotes||'')}
 const retry=()=>{setLoading(true);setError('');void fetchOrder().then(data=>{applyOrder(data);setLoadedId(id||'')}).catch(reason=>{setOrder(null);setLoadedId(id||'');setError(reason instanceof Error?reason.message:'Unable to load order')}).finally(()=>setLoading(false))}
 useEffect(()=>{let active=true;if(id)void fetchOrder().then(data=>{if(active){applyOrder(data);setLoadedId(id)}}).catch(reason=>{if(active){setOrder(null);setLoadedId(id);setError(reason instanceof Error?reason.message:'Unable to load order')}}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[fetchOrder,id])
 const save=async(event:FormEvent)=>{event.preventDefault();if(saving||!id)return;setSaving(true);setError('');try{const response=await adminFetch(`/api/admin/orders/${encodeURIComponent(id)}`,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({orderStatus:status,trackingNumber,courierName,adminNotes})});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Unable to save order changes');const saved=(data.order||data) as AdminOrder;setOrder(current=>current?{...current,...saved,orderStatus:saved.orderStatus||status,trackingNumber:saved.trackingNumber??trackingNumber,courierName:saved.courierName??courierName,adminNotes:saved.adminNotes??adminNotes}:current);setStatus(saved.orderStatus||status);setTrackingNumber(saved.trackingNumber??trackingNumber);setCourierName(saved.courierName??courierName);setAdminNotes(saved.adminNotes??adminNotes);notify('success','Order updates saved.','Order updated')}catch(reason){notify('error',reason instanceof Error?reason.message:'Unable to save order changes.')}finally{setSaving(false)}}
 const copyOrderId=async()=>{try{await navigator.clipboard.writeText(order?getOrderDisplayNumber(order):'');setCopiedId(true);window.setTimeout(()=>setCopiedId(false),1400);notify('success','Order ID copied to clipboard.')}catch{notify('error','Unable to copy the order ID. Please copy it manually.')}}
 const issueRecoveryAccess=async()=>{
  if(!order||!window.confirm('Confirm that customer ownership was verified before issuing guest order access?'))return
  setSaving(true);setError('');setRecoveryLink('')
  try{
   const response=await adminFetch(`/api/admin/orders/${encodeURIComponent(order.orderNumber||order._id)}/issue-access`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({ownerVerified:true})})
   const data=await response.json().catch(()=>({}))
   if(!response.ok)throw new Error(data.error||'Unable to issue recovery access')
   if(typeof data.accessUrl==='string')setRecoveryLink(new URL(data.accessUrl,window.location.origin).toString())
   notify('success','Verified guest access issued for this order.','Access issued')
  }catch(reason){notify('error',reason instanceof Error?reason.message:'Unable to issue recovery access.')}
  finally{setSaving(false)}
 }
 if(loading||loadedId!==id)return <div className="admin-order-page"><div className="admin-order-detail-skeleton" aria-label="Loading order details"><div/><div/><div/><div/></div></div>
 if(error&&!order)return <div className="admin-order-page"><div className="admin-order-error" role="alert"><p>{error}</p><button className="admin-primary-button" type="button" onClick={retry}><RefreshCw/> Retry</button></div></div>
 if(!order)return null
 const customer=order.customer||{}
 const items=Array.isArray(order.items)?order.items:[]
 // Stored subtotals use sale prices; original unit prices reconstruct the pre-discount subtotal for display.
 const netSubtotal=Number(order.subtotal??items.reduce((sum,item)=>sum+Number(item.total??Number(item.unitPrice||0)*Number(item.quantity||0)),0))
 const hasOriginalItemPrices=items.some(item=>item.originalUnitPrice!==undefined&&item.originalUnitPrice!==null)
 const originalSubtotal=hasOriginalItemPrices?items.reduce((sum,item)=>sum+Number(item.originalUnitPrice??item.unitPrice??0)*Number(item.quantity||0),0):null
 const storedDiscount=order.discountAmount??order.discount
 const discount=originalSubtotal!==null?Math.max(0,originalSubtotal-netSubtotal):storedDiscount===undefined||storedDiscount===null?null:Math.max(0,Number(storedDiscount))
 const shipping=Number(order.shippingFee||0)
 const total=Number(order.total??netSubtotal+shipping)
 const subtotal=originalSubtotal??(discount===null?netSubtotal:Math.abs(netSubtotal+shipping-total)<0.01?netSubtotal+discount:netSubtotal)
 const shippingAddress=[customer.address,customer.landmark,customer.city,customer.state,customer.pin].filter(Boolean).join(', ')
 const billingAddress=customer.billingAddress
 const initials=(customer.name||'').trim().split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0].toUpperCase()).join('')||'—'
 return <div className="admin-order-page">
  {error&&<div className="admin-error" role="alert"><span>{error}</span></div>}
  <section className="admin-order-summary" aria-label="Order summary">
   <div className="admin-order-summary-group admin-order-summary-id"><span className="admin-order-icon"><ShoppingBag aria-hidden="true"/></span><div><span className="admin-order-summary-label">Order ID</span><div className="admin-order-id-line"><strong>{getOrderDisplayNumber(order)}</strong><button type="button" aria-label={copiedId?'Order ID copied':'Copy order ID'} title={copiedId?'Copied':'Copy order ID'} onClick={()=>void copyOrderId()}>{copiedId?<CheckCircle2 aria-hidden="true"/>:<Copy aria-hidden="true"/>}</button></div></div></div>
   <div className="admin-order-summary-group admin-order-summary-date"><CalendarDays aria-hidden="true"/><div><span className="admin-order-summary-label">Order Date</span><strong>{orderDate(order.createdAt)}</strong></div></div>
   <div className="admin-order-summary-group admin-order-summary-status"><div><span className="admin-order-summary-label">Order Status</span><span className={`admin-order-status ${orderStatusClass(order.orderStatus)}`}>{order.orderStatus||'Pending'}</span></div></div>
   <Link className="admin-order-back-button" to="/admin/orders"><ArrowLeft aria-hidden="true"/> Back to Orders</Link>
  </section>
  <div className="admin-order-layout">
   <div className="admin-order-column admin-order-left-column">
    <section className="admin-order-card">
     <div className="admin-order-card-heading"><span className="admin-order-icon"><ShoppingCart aria-hidden="true"/></span><h2>Ordered Items ({orderItemCount(order)})</h2></div>
     {items.length?items.map((item,index)=><article className="admin-order-item" key={`${item.sku||item.productId||'item'}-${index}`}>{item.image?<img src={item.image} alt={item.name||'Ordered product'}/>:<span className="admin-order-item-placeholder"><Package aria-hidden="true"/></span>}<div className="admin-order-item-info"><strong>{item.name||'Product'}</strong><small>SKU: {item.sku||'Not recorded'}</small><span className="admin-order-quantity">Qty: {Number(item.quantity||0)}</span></div><strong className="admin-order-item-total">{formatINR(Number(item.total??Number(item.unitPrice||0)*Number(item.quantity||0)))}</strong></article>):<p className="admin-order-no-items">No item details are available for this order.</p>}
    </section>
    <section className="admin-order-card">
     <div className="admin-order-card-heading"><span className="admin-order-icon"><UserRound aria-hidden="true"/></span><h2>Customer Details</h2></div>
     <div className="admin-order-customer-details"><div className="admin-order-customer-primary"><span className="admin-order-avatar" aria-hidden="true">{initials}</span><div><strong>{customer.name||'Name not provided'}</strong><span><Phone aria-hidden="true"/>{customer.phone||'Phone not provided'}</span></div></div><div className="admin-order-customer-email"><Mail aria-hidden="true"/><span>{customer.email||'Email not provided'}</span></div></div>
    </section>
    <section className="admin-order-card">
     <div className="admin-order-card-heading"><span className="admin-order-icon"><MapPin aria-hidden="true"/></span><h2>Addresses</h2></div>
     <div className="admin-order-addresses"><article><h3><Truck aria-hidden="true"/>Shipping Address</h3><p>{shippingAddress||'Address not provided on this order.'}</p></article><article><h3><House aria-hidden="true"/>Billing Address</h3><p>{billingAddress||'No separate billing address on record.'}</p></article></div>
    </section>
   </div>
   <div className="admin-order-column admin-order-right-column">
    <section className="admin-order-card admin-order-payments">
     <div className="admin-order-card-heading"><span className="admin-order-icon"><CircleDollarSign aria-hidden="true"/></span><h2>Payment Summary</h2></div>
     <div className="admin-order-payment-rows"><p><span>Payment Method</span><strong>{order.paymentMethod||'Not recorded'}</strong></p><p><span>Payment Status</span><strong className={`admin-order-payment-status ${orderStatusClass(order.paymentStatus)}`}>{order.paymentStatus||'Not recorded'}</strong></p><p><span>Subtotal</span><strong>{formatINR(subtotal)}</strong></p><p><span>Discount</span><strong className={discount?'admin-order-discount':''}>{discount===null?'Not recorded':discount?`−${formatINR(discount)}`:formatINR(0)}</strong></p><p><span>Delivery Method</span><strong>{order.deliveryPartner||'Not recorded'}</strong></p>{order.shippingSnapshot?.pinCode&&<p><span>Delivery PIN</span><strong>{order.shippingSnapshot.pinCode}</strong></p>}{order.shippingSnapshot?.totalSarees&&<p><span>Saree Quantity</span><strong>{order.shippingSnapshot.totalSarees}</strong></p>}{order.shippingSnapshot?.totalWeightGrams&&<p><span>Shipment Weight</span><strong>{(order.shippingSnapshot.totalWeightGrams/1000).toLocaleString('en-IN')} kg ({order.shippingSnapshot.billedWeightKg} kg billed)</strong></p>}{order.shippingSnapshot?.ratePerKgPaise!==undefined&&<p><span>Shipping Rate per kg</span><strong>{formatShippingINR(order.shippingSnapshot.ratePerKgPaise/100)}</strong></p>}{order.shippingSnapshot?.ratePerSareePaise!==undefined&&<p><span>Shipping Rate per Saree</span><strong>{formatShippingINR(order.shippingSnapshot.ratePerSareePaise/100)}</strong></p>}<p><span>Shipping Charge</span><strong>{formatShippingINR(shipping)}</strong></p></div>
     <div className="admin-order-grand-total"><strong>Grand Total</strong><strong>{formatShippingINR(total)}</strong></div>
    </section>
    <form className="admin-order-card admin-order-management" onSubmit={save}>
     <div className="admin-order-card-heading"><span className="admin-order-icon"><Package aria-hidden="true"/></span><h2>Fulfilment &amp; Notes</h2></div>
     <label>Order Status<select value={status} onChange={event=>setStatus(event.target.value)}>{ORDER_STATUSES.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
     <div className="admin-order-tracking-grid"><label>Tracking Number<input value={trackingNumber} onChange={event=>setTrackingNumber(event.target.value)} placeholder="Add tracking number"/></label><label>Courier Name<input value={courierName} onChange={event=>setCourierName(event.target.value)} placeholder="Add courier or delivery partner"/></label></div>
     <label>Admin Notes<textarea value={adminNotes} onChange={event=>setAdminNotes(event.target.value)} rows={4} placeholder="Internal notes about this order"/></label>
     <button className="admin-primary-button" type="submit" disabled={saving}>{saving?<RefreshCw aria-hidden="true"/>:<Save aria-hidden="true"/>}{saving?'Saving changes…':'Save Changes'}</button>
     <button className="admin-secondary-button" type="button" disabled={saving} onClick={()=>void issueRecoveryAccess()}><ShieldCheck aria-hidden="true"/>Issue Verified Guest Access</button>
     {recoveryLink&&<label>Verified recovery link<input readOnly value={recoveryLink} onFocus={event=>event.currentTarget.select()}/></label>}
    </form>
   </div>
  </div>
 </div>
}
function getCategoryDisplayTitle(category:CategoryImage){
 const metadata=COLLECTION_CATEGORIES.find(item=>item.id===category.id)
 const title=category.title?.trim()||metadata?.title||category.id
 return metadata&&title.toLowerCase()===metadata.title.toLowerCase()?metadata.title.toLowerCase().replace(/\b\w/g,char=>char.toUpperCase()):title
}
type SortableCategoryCardProps={category:CategoryImage;position:number;uploading:boolean;disabled:boolean;onUpload:(id:string,file:File)=>void;onRemove:(id:string)=>void;onDeleteCategory:(id:string)=>void;onEditText:(id:string)=>void}
function SortableCategoryCard({category,position,uploading,disabled,onUpload,onRemove,onDeleteCategory,onEditText}:SortableCategoryCardProps){
 const {attributes,listeners,setNodeRef,setActivatorNodeRef,transform,transition,isDragging}=useSortable({id:category.id,disabled})
 const [menuOpen,setMenuOpen]=useState(false)
 const menuRef=useRef<HTMLDivElement|null>(null)
 useEffect(()=>{
  if(!menuOpen)return
  const close=(event:MouseEvent)=>{if(!menuRef.current?.contains(event.target as Node))setMenuOpen(false)}
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setMenuOpen(false)}
  document.addEventListener('mousedown',close)
  document.addEventListener('keydown',escape)
  return()=>{document.removeEventListener('mousedown',close);document.removeEventListener('keydown',escape)}
 },[menuOpen])
 const displayTitle=getCategoryDisplayTitle(category)
 return <article ref={setNodeRef} className={`category-image-editor sortable-category-card${isDragging?' dragging':''}`} style={{transform:CSS.Transform.toString(transform),transition}}>
  <div className="category-card-header">
   <span className="category-position">{String(position).padStart(2,'0')}</span>
   <button ref={setActivatorNodeRef} className="category-drag-handle" type="button" aria-label={`Drag ${displayTitle}`} {...attributes} {...listeners}><GripVertical/></button>
   <div className="category-card-menu" ref={menuRef}>
    <button className="category-menu-trigger" type="button" disabled={disabled} aria-expanded={menuOpen} aria-label={`Actions for ${displayTitle}`} onClick={()=>setMenuOpen(open=>!open)}><MoreHorizontal/></button>
    {menuOpen&&<div className="category-action-menu"><button type="button" disabled={disabled} onClick={()=>{document.getElementById(`category-image-${category.id}`)?.click();setMenuOpen(false)}}><Pencil/> Edit Image</button><button type="button" disabled={disabled} onClick={()=>{onEditText(category.id);setMenuOpen(false)}}><Pencil/> Edit Text</button>{category.image&&<button type="button" className="danger" disabled={disabled} onClick={()=>{if(window.confirm(`Remove the ${displayTitle} category image?`))onRemove(category.id);setMenuOpen(false)}}><Trash2/> Remove Image</button>}<button type="button" className="danger" disabled={disabled} onClick={()=>{onDeleteCategory(category.id);setMenuOpen(false)}}><Trash2/> Delete Category</button></div>}
   </div>
  </div>
  <div className="category-image-preview">{category.image?<img src={category.image} alt={`${displayTitle} preview`}/>:<div><ImagePlus/><span>No image uploaded</span></div>}</div>
  <strong className="category-card-name">{displayTitle}</strong>
  {uploading?<small className="category-image-status" role="status">Uploading…</small>:category.image&&<small className="category-image-status">Image configured</small>}
  <input id={`category-image-${category.id}`} className="admin-banner-file-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)onUpload(category.id,file)}}/>
 </article>
}
type SortableCarouselCardProps={slide:BannerSlide;position:number;uploading:boolean;disabled:boolean;onEdit:(index:number)=>void;onChangeImage:(index:number)=>void;onDelete:(index:number)=>void}
function SortableCarouselCard({slide,position,uploading,disabled,onEdit,onChangeImage,onDelete}:SortableCarouselCardProps){
 const {attributes,listeners,setNodeRef,setActivatorNodeRef,transform,transition,isDragging}=useSortable({id:`carousel-${position-1}`,disabled})
 return <article ref={setNodeRef} className={`carousel-slide-card${isDragging?' dragging':''}`} style={{transform:CSS.Transform.toString(transform),transition}}>
  <div className="carousel-slide-header"><strong>Slide {String(position).padStart(2,'0')}</strong><button ref={setActivatorNodeRef} className="carousel-slide-grip" type="button" aria-label={`Drag slide ${position}`} {...attributes} {...listeners}><GripVertical/></button><details className="carousel-slide-menu"><summary aria-label={`Actions for slide ${position}`} aria-disabled={disabled} onClick={event=>{if(disabled)event.preventDefault()}}><MoreHorizontal/></summary><div><button type="button" disabled={disabled} onClick={()=>onEdit(position-1)}><Pencil/> Edit Slide</button><button type="button" disabled={disabled} onClick={()=>onChangeImage(position-1)}><ImagePlus/> Change Image</button><button type="button" className="danger" disabled={disabled} onClick={()=>onDelete(position-1)}><Trash2/> Delete Slide</button></div></details></div>
  <div className="carousel-slide-preview">{slide.image?<img src={slide.image} alt={slide.title||`Slide ${position}`}/>:<div><ImagePlus/><span>No image</span></div>}</div>
  {uploading&&<small className="category-image-status" role="status">Uploading image…</small>}
  <dl className="carousel-slide-readonly">
   <div className="carousel-title-info"><dt>Banner Title</dt><dd>{slide.title||'—'}</dd></div>
   <div className="carousel-secondary-info">
    <div><dt>Button Text</dt><dd className="carousel-button-pill">{slide.buttonText||'—'}</dd></div>
    <div><dt>Destination Path</dt><dd className="carousel-path"><ExternalLink/> {slide.link||'—'}</dd></div>
   </div>
  </dl>
 </article>
}
function AdminSettings(){
 const {notify}=useAdminToasts()
 const [message,setMessage]=useState('')
 const [messageType,setMessageType]=useState<'success'|'error'>('success')
 const [settings,setSettings]=useState<any>(null)
 const [adminAccount,setAdminAccount]=useState<{username?:string;role?:string}|null>(null)
 const [accountLoading,setAccountLoading]=useState(true)
 const [passwordFields,setPasswordFields]=useState({currentPassword:'',newPassword:'',confirmPassword:''})
 const [passwordVisible,setPasswordVisible]=useState({current:false,new:false,confirm:false})
 const [passwordSaving,setPasswordSaving]=useState(false)
 const [passwordMessage,setPasswordMessage]=useState<{type:'success'|'error';text:string}|null>(null)
 const [slides,setSlides]=useState<BannerSlide[]>(DEFAULT_BANNER_SLIDES)
 const [categoryImages,setCategoryImages]=useState<CategoryImage[]>(()=>normalizeCategoryImages(undefined))
 const [loading,setLoading]=useState(true)
 const [saving,setSaving]=useState(false)
 const [uploadingIndex,setUploadingIndex]=useState<number|null>(null)
 const [uploadingCategoryId,setUploadingCategoryId]=useState<string|null>(null)
 const [uploadingSlideDraft,setUploadingSlideDraft]=useState(false)
 const [activeTab,setActiveTab]=useState<'carousel'|'categories'|'checkout'|'security'>('carousel')
 const [categoryDirty,setCategoryDirty]=useState(false)
 const imageUploadInProgress=useRef(false)
 const [addCategoryOpen,setAddCategoryOpen]=useState(false)
 const [newCategoryName,setNewCategoryName]=useState('')
 const [newCategoryFile,setNewCategoryFile]=useState<File|null>(null)
 const [newCategoryPreview,setNewCategoryPreview]=useState('')
 const newCategoryPreviewUrl=useRef<string|null>(null)
 const [newCategoryError,setNewCategoryError]=useState('')
 const [addingCategory,setAddingCategory]=useState(false)
 const [categoryTitleEdit,setCategoryTitleEdit]=useState<{id:string;title:string}|null>(null)
 const [categoryTitleError,setCategoryTitleError]=useState('')
 const [slideModal,setSlideModal]=useState<{mode:'add'|'edit';index:number}|null>(null)
 const [slideDraft,setSlideDraft]=useState<BannerSlide>({image:'',title:'',buttonText:'SHOP NOW',link:'/collections'})
 const [slideFallbackLink,setSlideFallbackLink]=useState('/collections')
 const [slideModalError,setSlideModalError]=useState('')
 const [carouselProducts,setCarouselProducts]=useState<CarouselProductOption[]>([])
 const [carouselProductsLoading,setCarouselProductsLoading]=useState(true)
 const [carouselProductsError,setCarouselProductsError]=useState('')
 const [carouselProductSearch,setCarouselProductSearch]=useState('')
 const [carouselProductListOpen,setCarouselProductListOpen]=useState(false)
 const imageUploadBusy=uploadingIndex!==null||uploadingCategoryId!==null||uploadingSlideDraft||addingCategory
 const navigate=useNavigate()
 const {unauthenticate}=useAdminAuth()
 const sensors=useSensors(useSensor(PointerSensor,{activationConstraint:{distance:6}}),useSensor(TouchSensor,{activationConstraint:{delay:120,tolerance:8}}))
 const loadCarouselProducts=useCallback(async()=>{
  setCarouselProductsLoading(true)
  setCarouselProductsError('')
  try{
   setCarouselProducts(await fetchPublishedCarouselProducts())
  }catch(error){setCarouselProducts([]);setCarouselProductsError(error instanceof Error?error.message:'Unable to load published sarees.')}
  finally{setCarouselProductsLoading(false)}
 },[])
 const selectedCarouselProduct=carouselProducts.find(product=>product._id===slideDraft.productId)
 const matchingCarouselProducts=carouselProducts.filter(product=>`${product.name} ${product.sku} ${carouselProductCategory(product)} ${product.category||''} ${product.fabricDetails||''}`.toLowerCase().includes(carouselProductSearch.trim().toLowerCase()))
 useEffect(()=>{if(!slideModal)return;const previous=document.body.style.overflow;document.body.style.overflow='hidden';const close=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!imageUploadInProgress.current)setSlideModal(null)};document.addEventListener('keydown',close);requestAnimationFrame(()=>document.querySelector<HTMLElement>('.carousel-slide-modal button, .carousel-slide-modal input')?.focus());return()=>{document.body.style.overflow=previous;document.removeEventListener('keydown',close)}},[slideModal])
 useEffect(()=>()=>{if(newCategoryPreviewUrl.current)URL.revokeObjectURL(newCategoryPreviewUrl.current)},[])
 useEffect(()=>{
  let active=true
  fetchPublishedCarouselProducts().then(products=>{if(active)setCarouselProducts(products)}).catch(error=>{if(active){setCarouselProducts([]);setCarouselProductsError(error instanceof Error?error.message:'Unable to load published sarees.')}}).finally(()=>{if(active)setCarouselProductsLoading(false)})
  return()=>{active=false}
 },[])
 useEffect(()=>{fetch('/api/settings').then(r=>r.ok?r.json():Promise.reject(new Error('Unable to load settings'))).then(data=>{setSettings(data);if(Array.isArray(data.banners)&&data.banners.length)setSlides(data.banners);setCategoryImages(normalizeCategoryImages(data.categoryImages))}).catch(()=>setMessage('Unable to load store settings')).finally(()=>setLoading(false))},[])
 useEffect(()=>{adminFetch('/api/admin/account').then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Unable to load administrator profile');setAdminAccount(data)}).catch(error=>setPasswordMessage({type:'error',text:error instanceof Error?error.message:'Unable to load administrator profile'})).finally(()=>setAccountLoading(false))},[])
 const updateSlide=(index:number,updates:Partial<BannerSlide>)=>setSlides(current=>current.map((slide,i)=>i===index?{...slide,...updates}:slide))
 const updateCategoryImage=(id:string,updates:Partial<CategoryImage>)=>{setCategoryImages(current=>current.map(category=>category.id===id?{...category,...updates}:category));setCategoryDirty(true)}
 const openCategoryTitleEdit=(id:string)=>{const category=categoryImages.find(item=>item.id===id);if(!category)return;setCategoryTitleEdit({id,title:getCategoryDisplayTitle(category)});setCategoryTitleError('')}
 const saveCategoryTitle=()=>{
  if(!categoryTitleEdit)return
  const title=categoryTitleEdit.title.trim()
  if(title.length<2||title.length>80){setCategoryTitleError('Category text must be between 2 and 80 characters.');return}
  if(categoryImages.some(category=>category.id!==categoryTitleEdit.id&&getCategoryDisplayTitle(category).toLowerCase()===title.toLowerCase())){setCategoryTitleError('A category with this name already exists.');return}
  const current=categoryImages.find(category=>category.id===categoryTitleEdit.id)
  if(!current){setCategoryTitleEdit(null);return}
  if(title!==getCategoryDisplayTitle(current)){
   setCategoryImages(items=>items.map(category=>category.id===categoryTitleEdit.id?{...category,title}:category))
   setCategoryDirty(true)
   notify('info','Category text updated. Save settings to publish the change.')
  }
  setCategoryTitleEdit(null)
  setCategoryTitleError('')
 }
 const uploadBanner=async(index:number,file:File)=>{
  if(imageUploadInProgress.current||!slides[index])return
  imageUploadInProgress.current=true
  setUploadingIndex(index)
  const previous=slides[index]
  const previewUrl=URL.createObjectURL(file)
  updateSlide(index,{image:previewUrl,imageKey:undefined})
  try{const uploaded=await uploadAdminImage(file);updateSlide(index,{image:uploaded.url,imageKey:uploaded.key});notify('success','Banner image uploaded. Save settings to publish it.','Image uploaded')}
  catch(error){setSlides(current=>current.map((slide,currentIndex)=>currentIndex===index?previous:slide));notify('error',error instanceof Error?error.message:'Unable to upload banner image.')}
  finally{URL.revokeObjectURL(previewUrl);imageUploadInProgress.current=false;setUploadingIndex(null)}
 }
 const uploadCategoryImage=async(id:string,file:File)=>{
  const previous=categoryImages.find(category=>category.id===id)
  if(imageUploadInProgress.current||!previous)return
  const wasDirty=categoryDirty
  imageUploadInProgress.current=true
  setUploadingCategoryId(id)
  const previewUrl=URL.createObjectURL(file)
  updateCategoryImage(id,{image:previewUrl,imageKey:undefined})
  try{const uploaded=await uploadAdminImage(file);updateCategoryImage(id,{image:uploaded.url,imageKey:uploaded.key});notify('success','Category image uploaded. Save settings to publish it.','Image uploaded')}
  catch(error){setCategoryImages(current=>current.map(category=>category.id===id?previous:category));setCategoryDirty(wasDirty);notify('error',error instanceof Error?error.message:'Unable to upload category image.')}
  finally{URL.revokeObjectURL(previewUrl);imageUploadInProgress.current=false;setUploadingCategoryId(null)}
 }
 const selectNewCategoryFile=(file?:File)=>{
  if(!file)return
  if(newCategoryPreviewUrl.current)URL.revokeObjectURL(newCategoryPreviewUrl.current)
  const previewUrl=URL.createObjectURL(file)
  newCategoryPreviewUrl.current=previewUrl
  setNewCategoryFile(file)
  setNewCategoryPreview(previewUrl)
  setNewCategoryError('')
 }
 const addCategory=async()=>{
  const name=newCategoryName.trim()
  if(!name||!newCategoryFile){setNewCategoryError(!name?'Category name is required.':'Category image is required.');return}
  if(categoryImages.some(category=>{const existingTitle=category.title||COLLECTION_CATEGORIES.find(item=>item.id===category.id)?.title||'';return existingTitle.trim().toLowerCase()===name.toLowerCase()})){setNewCategoryError('A category with this name already exists.');return}
  if(imageUploadInProgress.current)return
  imageUploadInProgress.current=true
  setAddingCategory(true);setNewCategoryError('')
  try{
   const data=await uploadAdminImage(newCategoryFile)
   const base=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'category'
   let id=base;let suffix=2
   while(categoryImages.some(category=>category.id===id))id=`${base}-${suffix++}`
   setCategoryImages(current=>[...current,{id,title:name,image:data.url,imageKey:data.key}])
   if(newCategoryPreviewUrl.current)URL.revokeObjectURL(newCategoryPreviewUrl.current)
   newCategoryPreviewUrl.current=null
   setCategoryDirty(true);setAddCategoryOpen(false);setNewCategoryName('');setNewCategoryFile(null);setNewCategoryPreview('');notify('success','Category added. Save settings to publish it.')
  }catch(error){notify('error',error instanceof Error?error.message:'Unable to add category.')}
  finally{imageUploadInProgress.current=false;setAddingCategory(false)}
 }
 const save=async(e:FormEvent)=>{e.preventDefault();if(activeTab==='checkout')return;if(imageUploadInProgress.current){setMessageType('error');setMessage('Wait for image uploads to finish before saving.');return}if(!slides.length||slides.some(slide=>!slide.image.trim()||!slide.title.trim()||!slide.buttonText.trim()||!slide.link.trim())){setMessageType('error');setMessage('Each banner needs an image, title, button text and destination.');return}if(slides.some(slide=>!slide.link.startsWith('/')||slide.link.startsWith('//'))){setMessageType('error');setMessage('Banner destinations must be internal paths beginning with /.');return}setSaving(true);setMessage('');try{const response=await adminFetch('/api/admin/settings',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({banners:slides,categoryImages})});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Unable to save settings');setSettings((current:any)=>({...current,banners:slides,categoryImages}));setCategoryDirty(false);window.dispatchEvent(new CustomEvent('nila:store-settings-updated',{detail:{banners:slides,categoryImages}}));notify('success','Settings saved. Updates are live.','Settings saved')}catch(error){notify('error',error instanceof Error?error.message:'Unable to save settings.')}finally{setSaving(false)}}
 const savePassword=async()=>{
  if(passwordSaving)return
  if(passwordFields.newPassword.length<12){setPasswordMessage({type:'error',text:'New password must contain at least 12 characters.'});return}
  if(passwordFields.newPassword!==passwordFields.confirmPassword){setPasswordMessage({type:'error',text:'New password and confirmation do not match.'});return}
  if(passwordFields.currentPassword===passwordFields.newPassword){setPasswordMessage({type:'error',text:'New password must be different from the current password.'});return}
  setPasswordSaving(true);setPasswordMessage(null)
  try{
   const response=await adminFetch('/api/admin/account/password',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(passwordFields)})
   const data=await response.json().catch(()=>({}))
   if(!response.ok)throw new Error(data.error||'Unable to change password')
   setPasswordFields({currentPassword:'',newPassword:'',confirmPassword:''})
   notify('success','Password changed. This administrator account has been signed out on all devices.','Password changed')
   window.setTimeout(()=>{unauthenticate();navigate('/admin/login',{replace:true})},1400)
  }catch(error){notify('error',error instanceof Error?error.message:'Unable to change password.')}
  finally{setPasswordSaving(false)}
 }
 const cancelPasswordChange=()=>{setPasswordFields({currentPassword:'',newPassword:'',confirmPassword:''});setPasswordMessage(null);setPasswordVisible({current:false,new:false,confirm:false})}
 const strengthScore=(password:string)=>password.length<12?0:Math.min(4,Number(password.length>=16)+Number(/[a-z]/.test(password)&&/[A-Z]/.test(password))+Number(/\d/.test(password))+Number(/[^A-Za-z0-9]/.test(password)))
 const openSlideModal=(mode:'add'|'edit',index=0)=>{
  document.querySelectorAll('.carousel-slide-menu[open]').forEach(menu=>menu.removeAttribute('open'))
  const draft=mode==='edit'&&slides[index]?{...slides[index]}:{image:'',title:'',buttonText:'SHOP NOW',link:'/collections'}
  setSlideDraft(draft)
  setSlideFallbackLink(draft.productId?'/collections':draft.link||'/collections')
  setCarouselProductSearch('')
  setCarouselProductListOpen(false)
  setSlideModalError('')
  setSlideModal({mode,index})
 }
 const uploadSlideDraft=async(file:File)=>{
  if(imageUploadInProgress.current)return
  imageUploadInProgress.current=true
  setUploadingSlideDraft(true)
  const previous=slideDraft
  const previewUrl=URL.createObjectURL(file)
  setSlideDraft(current=>({...current,image:previewUrl,imageKey:undefined}))
  try{const uploaded=await uploadAdminImage(file);setSlideDraft(current=>({...current,image:uploaded.url,imageKey:uploaded.key}));notify('success','Banner image uploaded.','Image uploaded')}
  catch(error){setSlideDraft(previous);notify('error',error instanceof Error?error.message:'Unable to upload banner image.')}
  finally{URL.revokeObjectURL(previewUrl);imageUploadInProgress.current=false;setUploadingSlideDraft(false)}
 }
 const saveSlideModal=()=>{
  if(slideModal?.mode==='add'&&!slideDraft.productId){setSlideModalError('Select a published saree before adding this slide.');return}
  if(!slideDraft.image.trim()||!slideDraft.title.trim()||!slideDraft.buttonText.trim()||!slideDraft.link.trim()){setSlideModalError('Banner image, title and button text are required.');return}
  if(slideModal?.mode==='edit')setSlides(current=>current.map((slide,index)=>index===slideModal.index?{...slideDraft}:slide))
  else setSlides(current=>[...current,{...slideDraft}])
  setSlideModal(null)
  setSlideModalError('')
 }
 if(loading)return <><div className="admin-page-loading">Loading settings…</div></>
 if(!settings)return <><div className="admin-error"><span>{message||'Unable to load store settings.'}</span></div></>
 return <>
  <form className="admin-form" onSubmit={save}>
   {message&&messageType==='error'&&<div className="admin-error form-error" role="alert">{message}</div>}
   <div className="settings-tabs" role="group" aria-label="Settings sections">
    <button type="button" className={activeTab==='carousel'?'active':''} aria-pressed={activeTab==='carousel'} onClick={()=>setActiveTab('carousel')}>Collection Carousel</button>
    <button type="button" className={activeTab==='categories'?'active':''} aria-pressed={activeTab==='categories'} onClick={()=>setActiveTab('categories')}>Discover Categories</button>
    <button type="button" className={activeTab==='checkout'?'active':''} aria-pressed={activeTab==='checkout'} onClick={()=>setActiveTab('checkout')}>Checkout</button>
    <button type="button" className={activeTab==='security'?'active':''} aria-pressed={activeTab==='security'} onClick={()=>setActiveTab('security')}>Account &amp; Security</button>
   </div>
   {activeTab==='checkout'&&<CheckoutShippingSettings/>}
   <section className="admin-form-card banner-settings-card settings-tab-panel" hidden={activeTab!=='carousel'}>
    <div className="banner-settings-heading">
     <div><h2>Collection carousel</h2><p>Manage the slides shown at the top of All Collections.</p></div>
     <button className="admin-secondary-button" type="button" disabled={slides.length>=6||imageUploadBusy} onClick={()=>openSlideModal('add')}><Plus/> Add Slide</button>
    </div>
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({active,over}:DragEndEvent)=>{if(over&&active.id!==over.id){setSlides(current=>{const oldIndex=Number(String(active.id).replace('carousel-',''));const newIndex=Number(String(over.id).replace('carousel-',''));return arrayMove(current,oldIndex,newIndex)})}}}>
     <SortableContext items={slides.map((_,index)=>`carousel-${index}`)} strategy={rectSortingStrategy}>
      <div className="carousel-card-grid">{slides.map((slide,index)=><SortableCarouselCard key={`carousel-${index}`} slide={slide} position={index+1} uploading={uploadingIndex===index} disabled={imageUploadBusy} onEdit={index=>openSlideModal('edit',index)} onChangeImage={index=>document.getElementById(`carousel-image-${index}`)?.click()} onDelete={index=>{if(slides.length>1&&window.confirm(`Delete slide ${index+1}?`))setSlides(current=>current.filter((_,i)=>i!==index))}}/>)} </div>
     </SortableContext>
    </DndContext>
    {slides.map((_,index)=><input key={`carousel-input-${index}`} id={`carousel-image-${index}`} className="admin-banner-file-input carousel-image-input" type="file" accept="image/jpeg,image/png,image/webp" disabled={imageUploadBusy} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void uploadBanner(index,file)}}/>)}
    {slideModal&&<div className="carousel-modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!uploadingSlideDraft)setSlideModal(null)}}><section className="carousel-slide-modal" role="dialog" aria-modal="true" aria-labelledby="slide-modal-title">
     <header className="carousel-modal-header"><h2 id="slide-modal-title">{slideModal.mode==='add'?'Add Slide':'Edit Slide'}</h2><button type="button" aria-label="Close" disabled={uploadingSlideDraft} onClick={()=>setSlideModal(null)}><X/></button></header>
     <div className="carousel-modal-content">
      <div className="carousel-modal-image-column">{slideDraft.image?<div className="carousel-modal-preview"><img src={slideDraft.image} alt="Banner preview"/></div>:<div className="carousel-modal-preview carousel-modal-preview-empty"><ImagePlus/><span>Banner image required</span></div>}<label className="carousel-change-image"><ImagePlus/> {uploadingSlideDraft?'Uploading…':'Change Image'}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={imageUploadBusy} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void uploadSlideDraft(file)}}/></label></div>
      <div className="carousel-modal-fields">
        <label className="carousel-modal-field">Banner Title<input value={slideDraft.title} maxLength={100} disabled={uploadingSlideDraft} onChange={event=>{setSlideDraft(current=>({...current,title:event.target.value}));setSlideModalError('')}}/></label>
        <label className="carousel-modal-field">Button Text<input value={slideDraft.buttonText} maxLength={30} disabled={uploadingSlideDraft} onChange={event=>{setSlideDraft(current=>({...current,buttonText:event.target.value}));setSlideModalError('')}}/></label>
        <label className="carousel-modal-field">Select Saree<input type="search" role="combobox" aria-autocomplete="list" aria-expanded={carouselProductListOpen} aria-controls="carousel-product-options" value={carouselProductSearch} placeholder="Search by name, SKU or category" disabled={carouselProductsLoading||Boolean(carouselProductsError)} onFocus={()=>setCarouselProductListOpen(true)} onChange={event=>{setCarouselProductSearch(event.target.value);setCarouselProductListOpen(true)}}/></label>
        {carouselProductsLoading&&<p className="carousel-products-message" role="status">Loading published sarees…</p>}
        {carouselProductsError&&<div className="carousel-products-error" role="alert"><span>{carouselProductsError}</span><button type="button" onClick={()=>void loadCarouselProducts()}>Try again</button></div>}
        {carouselProductListOpen&&!carouselProductsLoading&&!carouselProductsError&&<div className="carousel-product-options" id="carousel-product-options" role="listbox" aria-label="Published sarees">{matchingCarouselProducts.length?matchingCarouselProducts.map(product=><button type="button" role="option" aria-selected={product._id===slideDraft.productId} key={product._id} onClick={()=>{setSlideDraft(current=>({...current,productId:product._id,link:`/products/${encodeURIComponent(product.slug)}`}));setCarouselProductSearch('');setCarouselProductListOpen(false);setSlideModalError('')}}><span className="carousel-product-option-image">{product.images[0]?<img src={product.images[0].url} alt=""/>:<Package/>}</span><span className="carousel-product-option-details"><strong>{product.name}</strong><small>{product.sku} · {carouselProductCategory(product)}</small><small>{formatINR(product.price)}</small></span></button>):<p role="status">No published sarees match your search.</p>}</div>}
        {selectedCarouselProduct?<div className="carousel-selected-product"><span className="carousel-selected-label">Selected saree</span><div className="carousel-product-option-image">{selectedCarouselProduct.images[0]?<img src={selectedCarouselProduct.images[0].url} alt=""/>:<Package/>}</div><div className="carousel-product-option-details"><strong>{selectedCarouselProduct.name}</strong><small>{selectedCarouselProduct.sku} · {carouselProductCategory(selectedCarouselProduct)}</small><small>{formatINR(selectedCarouselProduct.price)}</small></div><button type="button" onClick={()=>{setSlideDraft(current=>({...current,productId:undefined,link:slideFallbackLink}));setSlideModalError('')}}>Clear selection</button></div>:slideDraft.productId&&!carouselProductsLoading?<p className="carousel-products-message" role="status">This saree is no longer published or available. Its saved destination is preserved; select another saree to replace it.</p>:!slideDraft.productId&&<p className="carousel-products-message">{slideModal.mode==='add'?'Select a published saree to link this new slide.':'No saree selected. The existing destination will remain unchanged unless you select one.'}</p>}
        {slideModalError&&<p className="carousel-products-error" role="alert">{slideModalError}</p>}
      </div>
     </div>
     <footer className="carousel-modal-footer"><button type="button" className="carousel-modal-cancel" disabled={uploadingSlideDraft} onClick={()=>setSlideModal(null)}>Cancel</button><button type="button" className="carousel-modal-save" disabled={imageUploadBusy} onClick={saveSlideModal}>{slideModal.mode==='add'?'Add Slide':'Save Changes'}</button></footer>
    </section></div>}
   </section>
   <section className="admin-form-card category-settings-card settings-tab-panel" hidden={activeTab!=='categories'}>
    <div className="banner-settings-heading">
      <div className="category-section-copy">
       <h2>Discover Categories</h2>
       <p>Upload or replace the images shown on the homepage category cards.</p>
       <p>Drag categories to rearrange their homepage display order.</p>
      </div>
      <div className="category-heading-actions">
       {categoryDirty&&<span className="category-unsaved">Unsaved changes</span>}
       <button type="button" className="admin-primary-button category-add-button" disabled={imageUploadBusy} onClick={()=>setAddCategoryOpen(true)}><Plus/> Add Category</button>
      </div>
    </div>
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({active,over}:DragEndEvent)=>{if(over&&active.id!==over.id){setCategoryImages(current=>{const oldIndex=current.findIndex(item=>item.id===active.id);const newIndex=current.findIndex(item=>item.id===over.id);return arrayMove(current,oldIndex,newIndex)});setCategoryDirty(true)}}}>
     <SortableContext items={categoryImages.map(category=>category.id)} strategy={rectSortingStrategy}>
      <div className="category-image-editors">
       {categoryImages.map((category,index)=><SortableCategoryCard key={category.id} category={category} position={index+1} uploading={uploadingCategoryId===category.id} disabled={imageUploadBusy} onUpload={(id,file)=>void uploadCategoryImage(id,file)} onEditText={openCategoryTitleEdit} onRemove={id=>{updateCategoryImage(id,{image:'',imageKey:undefined});notify('info','Image removed. Save settings to publish the change.')}} onDeleteCategory={id=>{const category=categoryImages.find(item=>item.id===id);if(category&&window.confirm(`Delete the ${getCategoryDisplayTitle(category)} category? Save settings to publish the change.`)){setCategoryImages(current=>current.filter(item=>item.id!==id));setCategoryDirty(true);notify('info','Category removed. Save settings to publish the change.')}}}/>)}
      </div>
     </SortableContext>
    </DndContext>
    {addCategoryOpen&&<div className="category-add-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget&&!addingCategory)setAddCategoryOpen(false)}}><section className="category-add-modal" role="dialog" aria-modal="true" aria-labelledby="add-category-title">
     <div className="category-add-modal-heading"><div><p>NEW CATEGORY</p><h2 id="add-category-title">Add Category</h2></div><button type="button" aria-label="Close" disabled={addingCategory} onClick={()=>setAddCategoryOpen(false)}><X/></button></div>
     <label className="category-add-field">Category Name<input value={newCategoryName} disabled={addingCategory} onChange={event=>setNewCategoryName(event.target.value)} placeholder="e.g. Silk Cotton"/></label>
     <div className={`category-add-drop${newCategoryPreview?' has-preview':''}`} onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();selectNewCategoryFile(event.dataTransfer.files?.[0])}}>
      {newCategoryPreview?<><img src={newCategoryPreview} alt="New category preview"/><button type="button" disabled={addingCategory} onClick={()=>{if(newCategoryPreviewUrl.current)URL.revokeObjectURL(newCategoryPreviewUrl.current);newCategoryPreviewUrl.current=null;setNewCategoryFile(null);setNewCategoryPreview('')}}>Remove</button></>:<><ImagePlus/><strong>Drag & drop category image</strong><span>or click to browse</span></>}
      <input type="file" accept="image/jpeg,image/png,image/webp" disabled={imageUploadBusy} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';selectNewCategoryFile(file)}}/>
     </div>
     {newCategoryError&&<p className="category-add-error">{newCategoryError}</p>}
     <div className="category-add-actions"><button type="button" className="category-add-cancel" disabled={addingCategory} onClick={()=>setAddCategoryOpen(false)}>Cancel</button><button type="button" className="admin-primary-button" disabled={imageUploadBusy} onClick={()=>void addCategory()}>{addingCategory?'Adding…':'Add Category'}</button></div>
    </section></div>}
   </section>
   {categoryTitleEdit&&<div className="category-add-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setCategoryTitleEdit(null)}}><section className="category-add-modal" role="dialog" aria-modal="true" aria-labelledby="category-title-edit-heading">
    <div className="category-add-modal-heading"><div><p>EDIT CATEGORY</p><h2 id="category-title-edit-heading">Edit Category Text</h2></div><button type="button" aria-label="Close" onClick={()=>setCategoryTitleEdit(null)}><X/></button></div>
    <label className="category-add-field">Category Name<input autoFocus value={categoryTitleEdit.title} maxLength={80} onChange={event=>{setCategoryTitleEdit(current=>current?{...current,title:event.target.value}:current);setCategoryTitleError('')}} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();saveCategoryTitle()}if(event.key==='Escape')setCategoryTitleEdit(null)}}/></label>
    {categoryTitleError&&<p className="category-add-error" role="alert">{categoryTitleError}</p>}
    <div className="category-add-actions"><button type="button" className="category-add-cancel" onClick={()=>setCategoryTitleEdit(null)}>Cancel</button><button type="button" className="admin-primary-button" onClick={saveCategoryTitle}>Save Text</button></div>
   </section></div>}
   {activeTab!=='security'&&activeTab!=='checkout'&&<div className="admin-form-actions"><button className="admin-primary-button" type="submit" disabled={saving||imageUploadBusy||Boolean(categoryTitleEdit)}>{saving?'Saving…':'Save Settings'}</button></div>}
  </form>
  {activeTab==='security'&&<section className="admin-form-card account-security-card">
   <div className="account-security-heading"><span><ShieldCheck aria-hidden="true"/></span><div><h2>Account &amp; Security</h2><p>Manage your administrator account and password.</p></div></div>
   {passwordMessage&&<div className={`account-security-message ${passwordMessage.type}`} role={passwordMessage.type==='error'?'alert':'status'}>{passwordMessage.text}</div>}
   <dl className="account-profile-summary">
    <div><dt>Admin username</dt><dd>{accountLoading?'Loading…':adminAccount?.username||'Not available'}</dd></div>
    <div><dt>Account role</dt><dd>{accountLoading?'Loading…':adminAccount?.role||'Administrator'}</dd></div>
   </dl>
   <div className="account-password-heading"><LockKeyhole aria-hidden="true"/><div><h3>Change Password</h3><p>Changing your password signs out all active administrator sessions.</p></div></div>
   <div className="account-password-fields">
    {([{key:'currentPassword',label:'Current Password',autoComplete:'current-password'},{key:'newPassword',label:'New Password',autoComplete:'new-password'},{key:'confirmPassword',label:'Confirm New Password',autoComplete:'new-password'}] as const).map(field=><label key={field.key}>{field.label}<span className="account-password-input"><input type={passwordVisible[field.key==='currentPassword'?'current':field.key==='newPassword'?'new':'confirm']?'text':'password'} autoComplete={field.autoComplete} value={passwordFields[field.key]} onChange={event=>{setPasswordFields(current=>({...current,[field.key]:event.target.value}));setPasswordMessage(null)}}/><button type="button" aria-label={passwordVisible[field.key==='currentPassword'?'current':field.key==='newPassword'?'new':'confirm']?'Hide password':'Show password'} onClick={()=>{const visibleKey=field.key==='currentPassword'?'current':field.key==='newPassword'?'new':'confirm';setPasswordVisible(current=>({...current,[visibleKey]:!current[visibleKey]}))}}>{passwordVisible[field.key==='currentPassword'?'current':field.key==='newPassword'?'new':'confirm']?<EyeOff aria-hidden="true"/>:<Eye aria-hidden="true"/>}</button></span></label>)}
   </div>
   <div className="account-password-strength" aria-live="polite"><div><span>Password strength</span><strong>{passwordFields.newPassword?['Weak','Weak','Fair','Good','Strong'][strengthScore(passwordFields.newPassword)]:'Not entered'}</strong></div><div className="account-password-strength-track" data-strength={strengthScore(passwordFields.newPassword)}><span/></div></div>
   <ul className="account-password-guidance"><li>Use at least 12 characters; longer passphrases are recommended.</li><li>Combine unrelated words, or use a mix of letters, numbers and symbols.</li><li>Avoid common passwords and never reuse this password.</li></ul>
   <div className="account-security-actions"><button className="admin-secondary-button" type="button" disabled={passwordSaving} onClick={cancelPasswordChange}>Cancel</button><button className="admin-primary-button" type="button" disabled={passwordSaving||!passwordFields.currentPassword||!passwordFields.newPassword||!passwordFields.confirmPassword} onClick={()=>void savePassword()}>{passwordSaving?<><RefreshCw className="spinning" aria-hidden="true"/>Saving Password…</>:<><ShieldCheck aria-hidden="true"/>Save Password</>}</button></div>
  </section>}
 </>
}
type AdminCustomer={
 _id:string;name:string;mobileNumber:string;email?:string;totalOrders?:number;totalAmountSpent?:number;completedOrders?:number;
 firstOrderAt?:string;latestOrderAt?:string;createdAt?:string;addresses?:Array<Record<string,unknown>>;needsReview?:boolean;reviewFlags?:string[]
}
type CustomerListResponse={customers:AdminCustomer[];page:number;pageSize?:number;pages:number;total:number;summary:{totalCustomers:number;newCustomers:number;returningCustomers:number;customersWithCompletedOrders:number};migration?:{reviewRequired?:number}}
type CustomerMigrationIssue={_id:string;orderId?:string;reason:string;phone?:string;customerId?:string;createdAt?:string}
type CustomerOrder={_id:string;orderNumber?:string;displayOrderNumber?:string;createdAt?:string;total?:number;orderStatus?:string;paymentStatus?:string;items?:Array<{name?:string;quantity?:number}>}
const adminDate=(value?:string)=>value&&Number.isFinite(Date.parse(value))?new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(value)):'—'
function AdminCustomerActions({customer,open,onOpenChange}:{customer:AdminCustomer;open:boolean;onOpenChange:(id:string|null)=>void}){
 const rootRef=useRef<HTMLDivElement|null>(null)
 const triggerRef=useRef<HTMLButtonElement|null>(null)
 const customerPath=`/admin/customers/${encodeURIComponent(customer._id)}`
 useEffect(()=>{
  if(!open)return
  const closeOutside=(event:PointerEvent)=>{if(event.target instanceof Node&&!rootRef.current?.contains(event.target))onOpenChange(null)}
  const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape'){onOpenChange(null);triggerRef.current?.focus()}}
  document.addEventListener('pointerdown',closeOutside)
  document.addEventListener('keydown',closeOnEscape)
  return()=>{document.removeEventListener('pointerdown',closeOutside);document.removeEventListener('keydown',closeOnEscape)}
 },[open,onOpenChange])
 return <div className="admin-customer-actions" ref={rootRef}>
  <button ref={triggerRef} type="button" className="admin-customer-actions-trigger" aria-label={`Actions for ${customer.name||'customer'}`} aria-haspopup="menu" aria-expanded={open} onClick={()=>onOpenChange(open?null:customer._id)}><MoreVertical aria-hidden="true"/></button>
  {open&&<div className="admin-customer-actions-menu" role="menu">
   <Link role="menuitem" to={customerPath} onClick={()=>onOpenChange(null)}><Eye aria-hidden="true"/>View Details</Link>
   <Link role="menuitem" to={`${customerPath}#edit-contact`} onClick={()=>onOpenChange(null)}><Pencil aria-hidden="true"/>Edit Customer</Link>
  </div>}
 </div>
}
function downloadCsv(filename:string,rows:Array<Record<string,unknown>>){
 const headers=Array.from(new Set(rows.flatMap(row=>Object.keys(row))))
 const quote=(value:unknown)=>`"${sanitizeCsvValue(value)}"`
 const csv=[headers.map(quote).join(','),...rows.map(row=>headers.map(key=>quote(row[key])).join(','))].join('\r\n')
 const url=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}))
 const anchor=document.createElement('a');anchor.href=url;anchor.download=filename;anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function downloadXlsx(filename:string,sheetName:string,rows:Array<Record<string,unknown>>){
 const headers=Array.from(new Set(rows.flatMap(row=>Object.keys(row))))
 const xmlEscape=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;')
 const columnName=(index:number)=>{let name='';for(let value=index+1;value>0;value=Math.floor((value-1)/26))name=String.fromCharCode(65+(value-1)%26)+name;return name}
 const allRows=[headers,...rows.map(row=>headers.map(header=>row[header]))]
 const sheetRows=allRows.map((row,rowIndex)=>`<row r="${rowIndex+1}">${row.map((value,columnIndex)=>{
  const address=`${columnName(columnIndex)}${rowIndex+1}`
  if(typeof value==='number'&&Number.isFinite(value))return`<c r="${address}"><v>${value}</v></c>`
  if(typeof value==='boolean')return`<c r="${address}" t="b"><v>${value?'1':'0'}</v></c>`
  return`<c r="${address}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(String(value??''))}</t></is></c>`
 }).join('')}</row>`).join('')
 const sheetNameSafe=xmlEscape(Array.from(sheetName).map(character=>'\\/?*[]:'.includes(character)?' ':character).join('').slice(0,31)||'Report')
 const files={
  '[Content_Types].xml':strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
  '_rels/.rels':strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
  'xl/workbook.xml':strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${sheetNameSafe}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
  'xl/_rels/workbook.xml.rels':strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
  'xl/worksheets/sheet1.xml':strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>`)
 }
 const url=URL.createObjectURL(new Blob([zipSync(files)],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}))
 const anchor=document.createElement('a');anchor.href=url;anchor.download=filename;anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000)
}
async function downloadPdf(title:string,filename:string,rows:Array<Record<string,unknown>>){
 const [{jsPDF},{default:autoTable}]=await Promise.all([import('jspdf'),import('jspdf-autotable')])
 const document=new jsPDF({orientation:'landscape',unit:'pt',format:'a4'})
 document.setFontSize(16);document.text(title,40,34)
 const columns=Array.from(new Set(rows.flatMap(row=>Object.keys(row))))
 autoTable(document,{startY:48,head:[columns],body:rows.map(row=>columns.map(column=>String(row[column]??''))),styles:{fontSize:7,cellPadding:4},headStyles:{fillColor:[93,62,41]}})
 document.save(filename)
}
const customerDateFromKey=(value:string)=>{const [year,month,day]=value.split('-').map(Number);return new Date(year,month-1,day)}
const customerDateKey=(date:Date)=>`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
const customerDateLabel=(value:string)=>{if(!value)return'';const date=customerDateFromKey(value);return`${String(date.getDate()).padStart(2,'0')}-${String(date.getMonth()+1).padStart(2,'0')}-${date.getFullYear()}`}
const CUSTOMER_TYPE_OPTIONS=[{value:'',label:'All Customers'},{value:'new',label:'New Customers'},{value:'returning',label:'Returning Customers'}] as const
function CustomersTypeDropdown({value,onChange}:{value:string;onChange:(value:string)=>void}){
 const [open,setOpen]=useState(false)
 const [activeIndex,setActiveIndex]=useState(()=>Math.max(0,CUSTOMER_TYPE_OPTIONS.findIndex(option=>option.value===value)))
 const selectedIndex=Math.max(0,CUSTOMER_TYPE_OPTIONS.findIndex(option=>option.value===value))
 const selectedOption=CUSTOMER_TYPE_OPTIONS[selectedIndex]
 const id=useId()
 const rootRef=useRef<HTMLDivElement|null>(null)
 const triggerRef=useRef<HTMLButtonElement|null>(null)
 const optionRefs=useRef<Array<HTMLButtonElement|null>>([])
 useEffect(()=>{
  if(!open)return
  const closeOutside=(event:PointerEvent)=>{if(event.target instanceof Node&&!rootRef.current?.contains(event.target))setOpen(false)}
  document.addEventListener('pointerdown',closeOutside)
  return()=>document.removeEventListener('pointerdown',closeOutside)
 },[open])
 useEffect(()=>{if(open)optionRefs.current[activeIndex]?.focus()},[open,activeIndex])
 const selectOption=(index:number)=>{
  const option=CUSTOMER_TYPE_OPTIONS[index]
  if(!option)return
  onChange(option.value)
  setActiveIndex(index)
  setOpen(false)
  triggerRef.current?.focus()
 }
 const openMenu=(index=selectedIndex)=>{setActiveIndex(index);setOpen(true)}
 const handleTriggerKeyDown=(event:React.KeyboardEvent<HTMLButtonElement>)=>{
  if(event.key==='ArrowDown'||event.key==='ArrowUp'||event.key==='Enter'||event.key===' '){
   event.preventDefault()
   if(!open)openMenu(event.key==='ArrowUp'?CUSTOMER_TYPE_OPTIONS.length-1:selectedIndex)
   else optionRefs.current[activeIndex]?.focus()
  }else if(event.key==='Escape'&&open){
   event.preventDefault()
   setOpen(false)
  }
 }
 const handleMenuKeyDown=(event:React.KeyboardEvent<HTMLDivElement>)=>{
  if(event.key==='Escape'){event.preventDefault();setOpen(false);triggerRef.current?.focus();return}
  let nextIndex:number
  if(event.key==='ArrowDown')nextIndex=(activeIndex+1)%CUSTOMER_TYPE_OPTIONS.length
  else if(event.key==='ArrowUp')nextIndex=(activeIndex-1+CUSTOMER_TYPE_OPTIONS.length)%CUSTOMER_TYPE_OPTIONS.length
  else if(event.key==='Home')nextIndex=0
  else if(event.key==='End')nextIndex=CUSTOMER_TYPE_OPTIONS.length-1
  else if(event.key==='Enter'||event.key===' '){event.preventDefault();selectOption(activeIndex);return}
  else return
  event.preventDefault()
  setActiveIndex(nextIndex)
  optionRefs.current[nextIndex]?.focus()
 }
 return <div className="admin-customer-type-dropdown" ref={rootRef}>
  <button ref={triggerRef} type="button" className="admin-customer-type-trigger" aria-label={`Customer type: ${selectedOption.label}`} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={()=>open?setOpen(false):openMenu()} onKeyDown={handleTriggerKeyDown}><Users aria-hidden="true"/><span>{selectedOption.label}</span><ChevronDown aria-hidden="true"/></button>
  {open&&<div id={id} className="admin-customer-type-menu" role="menu" aria-label="Customer type" onKeyDown={handleMenuKeyDown}>
   {CUSTOMER_TYPE_OPTIONS.map((option,index)=><button key={option.value||'all'} ref={element=>{optionRefs.current[index]=element}} type="button" role="menuitemradio" aria-checked={option.value===value} tabIndex={activeIndex===index?0:-1} className={`admin-customer-type-option${option.value===value?' is-selected':''}`} onFocus={()=>setActiveIndex(index)} onClick={()=>selectOption(index)}>{option.label}{option.value===value&&<Check aria-hidden="true"/>}</button>)}
  </div>}
 </div>
}
function CustomersDateRangePicker({from,to,onApply}:{from:string;to:string;onApply:(from:string,to:string)=>void}){
 const [open,setOpen]=useState(false)
 const [draftFrom,setDraftFrom]=useState(from)
 const [draftTo,setDraftTo]=useState(to)
 const [visibleMonth,setVisibleMonth]=useState(()=>{const selected=from||to;const date=selected?customerDateFromKey(selected):new Date();return new Date(date.getFullYear(),date.getMonth(),1)})
 const rootRef=useRef<HTMLDivElement|null>(null)
 const triggerRef=useRef<HTMLButtonElement|null>(null)
 const dialogId=useId()
 const calendarDays=useMemo(()=>{
  const year=visibleMonth.getFullYear()
  const month=visibleMonth.getMonth()
  const firstDay=new Date(year,month,1)
  const daysInMonth=new Date(year,month+1,0).getDate()
  const cells:Array<Date|null>=Array.from({length:firstDay.getDay()},()=>null)
  for(let day=1;day<=daysInMonth;day++)cells.push(new Date(year,month,day))
  while(cells.length%7)cells.push(null)
  return cells
 },[visibleMonth])
 const displayValue=from&&to?`${customerDateLabel(from)} - ${customerDateLabel(to)}`:from?customerDateLabel(from):to?customerDateLabel(to):'Select date range'
 useEffect(()=>{
  if(!open)return
  const closeOutside=(event:PointerEvent)=>{if(event.target instanceof Node&&!rootRef.current?.contains(event.target))setOpen(false)}
  const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);triggerRef.current?.focus()}}
  document.addEventListener('pointerdown',closeOutside)
  document.addEventListener('keydown',closeOnEscape)
  return()=>{document.removeEventListener('pointerdown',closeOutside);document.removeEventListener('keydown',closeOnEscape)}
 },[open])
 const openPicker=()=>{
  const selected=from||to
  const date=selected?customerDateFromKey(selected):new Date()
  setDraftFrom(from)
  setDraftTo(to)
  setVisibleMonth(new Date(date.getFullYear(),date.getMonth(),1))
  setOpen(true)
 }
 const selectDate=(date:Date)=>{
  const selected=customerDateKey(date)
  if(!draftFrom||draftTo){setDraftFrom(selected);setDraftTo('');return}
  if(selected<draftFrom){setDraftFrom(selected);setDraftTo(draftFrom)}
  else setDraftTo(selected)
 }
 const clearRange=()=>{setDraftFrom('');setDraftTo('');onApply('','')}
 const applyRange=()=>{
  if(!draftFrom&&!draftTo)return
  onApply(draftFrom,draftTo)
  setOpen(false)
  triggerRef.current?.focus()
 }
 return <div className="admin-customer-date-picker" ref={rootRef}>
  <button ref={triggerRef} type="button" className="admin-customer-date-trigger" aria-label={displayValue==='Select date range'?'Select date range':`Date range ${displayValue}`} aria-haspopup="dialog" aria-expanded={open} aria-controls={dialogId} onClick={()=>open?setOpen(false):openPicker()}><CalendarDays aria-hidden="true"/><span className={!from&&!to?'is-placeholder':''}>{displayValue}</span><ChevronDown aria-hidden="true"/></button>
  {open&&<div id={dialogId} className="admin-customer-calendar" role="dialog" aria-label="Select customer date range">
   <div className="admin-customer-calendar-header"><button type="button" aria-label="Previous month" onClick={()=>setVisibleMonth(current=>new Date(current.getFullYear(),current.getMonth()-1,1))}><ChevronLeft aria-hidden="true"/></button><strong>{visibleMonth.toLocaleDateString('en-IN',{month:'long',year:'numeric'})}</strong><button type="button" aria-label="Next month" onClick={()=>setVisibleMonth(current=>new Date(current.getFullYear(),current.getMonth()+1,1))}><ChevronRight aria-hidden="true"/></button></div>
   <div className="admin-customer-calendar-grid admin-customer-calendar-weekdays" aria-hidden="true">{['Su','Mo','Tu','We','Th','Fr','Sa'].map(day=><span key={day}>{day}</span>)}</div>
   <div className="admin-customer-calendar-grid">{calendarDays.map((date,index)=>{
    if(!date)return <span key={`empty-${index}`} aria-hidden="true"/>
    const key=customerDateKey(date)
    const isStart=key===draftFrom
    const isEnd=key===draftTo
    const isInRange=Boolean(draftFrom&&draftTo&&key>draftFrom&&key<draftTo)
    return <button key={key} type="button" className={`admin-customer-calendar-day${isInRange?' is-in-range':''}${isStart?' is-range-start':''}${isEnd?' is-range-end':''}`} aria-label={date.toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric'})} aria-pressed={isStart||isEnd} aria-current={key===customerDateKey(new Date())?'date':undefined} onClick={()=>selectDate(date)}>{date.getDate()}</button>
   })}</div>
   <div className="admin-customer-calendar-actions"><button type="button" className="admin-customer-calendar-clear" onClick={clearRange}>Clear</button><button type="button" className="admin-customer-calendar-apply" disabled={!draftFrom&&!draftTo} onClick={applyRange}>Apply</button></div>
  </div>}
 </div>
}
function AdminCustomers(){
 const {notify}=useAdminToasts()
 const [search,setSearch]=useState('')
 const [from,setFrom]=useState('')
 const [to,setTo]=useState('')
 const [type,setType]=useState('')
 const [sort,setSort]=useState('latestOrderAt')
 const [direction,setDirection]=useState<'asc'|'desc'>('desc')
 const [page,setPage]=useState(1)
 const [data,setData]=useState<CustomerListResponse|null>(null)
 const [migrationIssues,setMigrationIssues]=useState<CustomerMigrationIssue[]>([])
 const [migrationIssueError,setMigrationIssueError]=useState('')
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [openActionMenu,setOpenActionMenu]=useState<string|null>(null)
 const requestSequence=useRef(0)
 const exportMenuRef=useRef<HTMLDetailsElement|null>(null)
 useEffect(()=>{
  const closeOutside=(event:PointerEvent)=>{if(event.target instanceof Node&&!exportMenuRef.current?.contains(event.target)&&exportMenuRef.current?.open)exportMenuRef.current.open=false}
  const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape'&&exportMenuRef.current?.open){exportMenuRef.current.open=false;exportMenuRef.current.querySelector('summary')?.focus()}}
  document.addEventListener('pointerdown',closeOutside)
  document.addEventListener('keydown',closeOnEscape)
  return()=>{document.removeEventListener('pointerdown',closeOutside);document.removeEventListener('keydown',closeOnEscape)}
 },[])
 const load=useCallback(async()=>{
  const requestId=++requestSequence.current
  const params=new URLSearchParams({search,from,to,type,sort,direction,page:String(page)})
  try{
   const response=await adminFetch(`/api/admin/customers?${params}`);const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||'Unable to load customers');if(requestId!==requestSequence.current)return;setError('');setData(result as CustomerListResponse)
   if(Number(result.migration?.reviewRequired)>0){
    try{const issueResponse=await adminFetch('/api/admin/customers/migration-issues');const issueData=await issueResponse.json().catch(()=>({}));if(!issueResponse.ok)throw new Error(issueData.error||'Unable to load migration review items');if(requestId!==requestSequence.current)return;setMigrationIssues(Array.isArray(issueData.issues)?issueData.issues:[]);setMigrationIssueError('')}
    catch(reason){if(requestId===requestSequence.current)setMigrationIssueError(reason instanceof Error?reason.message:'Unable to load migration review items')}
   }else{setMigrationIssues([]);setMigrationIssueError('')}
  }
  catch(reason){if(requestId===requestSequence.current)setError(reason instanceof Error?reason.message:'Unable to load customers')}
  finally{if(requestId===requestSequence.current)setLoading(false)}
 },[search,from,to,type,sort,direction,page])
  useEffect(()=>{const timer=window.setTimeout(()=>void load(),180);return()=>window.clearTimeout(timer)},[load])
  const sortBy=(field:string)=>{setLoading(true);if(sort===field)setDirection(current=>current==='asc'?'desc':'asc');else{setSort(field);setDirection('asc')}setPage(1)}
 const summary=data?.summary
 const exportCustomers=async(format:'csv'|'xlsx'|'pdf')=>{
  try{
   const params=new URLSearchParams({search,from,to,type,sort,direction,page:'1',pageSize:'100'})
   const firstResponse=await adminFetch(`/api/admin/customers?${params}`)
   const firstData=await firstResponse.json().catch(()=>({}))
   if(!firstResponse.ok)throw new Error(firstData.error||'Unable to export customers')
   const records=[...(firstData.customers||[])] as AdminCustomer[]
   const pages=Number(firstData.pages||1)
   const remaining=await Promise.all(Array.from({length:Math.max(0,pages-1)},(_,index)=>{params.set('page',String(index+2));return adminFetch(`/api/admin/customers?${params}`).then(async response=>{const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result.error||'Unable to export customers');return result.customers as AdminCustomer[]})}))
   records.push(...remaining.flat())
   const rows=records.map(customer=>({customerId:customer._id,name:customer.name,mobileNumber:customer.mobileNumber,email:customer.email||'',totalOrders:Number(customer.totalOrders||0),completedOrders:Number(customer.completedOrders||0),totalAmountSpent:Number(customer.totalAmountSpent||0),firstOrderAt:customer.firstOrderAt||customer.createdAt||'',latestOrderAt:customer.latestOrderAt||''}))
   if(format==='csv')downloadCsv('nila-customers.csv',rows)
   else if(format==='xlsx')downloadXlsx('nila-customers.xlsx','Customers',rows)
   else await downloadPdf('Customer Directory','nila-customers.pdf',rows)
   notify('success','Customer directory exported.')
  }catch(reason){notify('error',reason instanceof Error?reason.message:'Unable to export customers.')}
 }
 const runExport=(format:'csv'|'xlsx'|'pdf')=>{if(exportMenuRef.current)exportMenuRef.current.open=false;void exportCustomers(format)}
 const hasActiveFilters=Boolean(search||from||to||type)
 const currentPage=data?.page??page
 const currentPageSize=data?.pageSize||20
 const count=data?.total??0
 const rangeStart=count?(currentPage-1)*currentPageSize+1:0
 const rangeEnd=Math.min(currentPage*currentPageSize,count)
 return <section className="admin-report-page admin-customers-page">
  <header className="admin-report-header admin-customers-header"><div className="admin-customers-page-title"><div><h1>Customers</h1><p>Manage customers and purchase history.</p></div></div><details className="admin-customers-export" ref={exportMenuRef}><summary aria-label="Export customers"><Download aria-hidden="true"/><span>Export</span><ChevronDown aria-hidden="true"/></summary><div className="admin-customers-export-menu" role="menu"><button type="button" role="menuitem" disabled={!data?.total} onClick={()=>runExport('csv')}><Download aria-hidden="true"/>CSV</button><button type="button" role="menuitem" disabled={!data?.total} onClick={()=>runExport('xlsx')}><FileSpreadsheet aria-hidden="true"/>Excel</button><button type="button" role="menuitem" disabled={!data?.total} onClick={()=>runExport('pdf')}><FileText aria-hidden="true"/>PDF</button></div></details></header>
  {Number(data?.migration?.reviewRequired)>0&&<section className="admin-report-table-card admin-customer-migration-review"><div className="admin-report-table-heading"><div><h2>Historical Order Review</h2><p>{data?.migration?.reviewRequired} order records could not be confidently matched to a customer. No existing order data was changed beyond safe links.</p></div><CircleAlert aria-hidden="true"/></div>{migrationIssueError&&<div className="admin-report-error" role="alert"><span>{migrationIssueError}</span></div>}<div className="admin-report-table-scroll"><table className="admin-report-table"><thead><tr><th>Order</th><th>Reason</th><th>Phone on order</th><th>Recorded</th></tr></thead><tbody>{migrationIssues.map(issue=><tr key={issue._id}><td>{issue.orderId?<Link to={`/admin/orders/${encodeURIComponent(issue.orderId)}`}>{issue.orderId}</Link>:'—'}</td><td>{issue.reason}</td><td>{issue.phone||'—'}</td><td>{adminDate(issue.createdAt)}</td></tr>)}{!migrationIssues.length&&!migrationIssueError&&<tr><td colSpan={4} className="admin-report-empty">Loading review items…</td></tr>}</tbody></table></div></section>}
  <div className="admin-report-kpis admin-customers-kpis">
   <article><span className="admin-customer-kpi-icon is-total"><Users aria-hidden="true"/></span><div><span>Total Customers</span><strong>{summary?.totalCustomers??'—'}</strong></div></article>
   <article><span className="admin-customer-kpi-icon is-new"><UserRound aria-hidden="true"/></span><div><span>New Customers</span><strong>{summary?.newCustomers??'—'}</strong><small>Last 30 days</small></div></article>
   <article><span className="admin-customer-kpi-icon is-returning"><RefreshCw aria-hidden="true"/></span><div><span>Returning Customers</span><strong>{summary?.returningCustomers??'—'}</strong></div></article>
   <article><span className="admin-customer-kpi-icon is-completed"><BadgeCheck aria-hidden="true"/></span><div><span>Customers With Completed Orders</span><strong>{summary?.customersWithCompletedOrders??'—'}</strong></div></article>
  </div>
  {error&&<div className="admin-report-error" role="alert"><CircleAlert aria-hidden="true"/><span>{error}</span><button type="button" onClick={()=>{setLoading(true);void load()}}>Retry</button></div>}
  <section className="admin-report-table-card admin-customers-directory">
   <div className="admin-report-table-heading admin-customers-directory-heading"><div className="admin-customers-directory-title"><span><Users aria-hidden="true"/></span><div><h2>Customer Directory</h2><p>Search and manage customer profiles.</p></div></div><p className="admin-customers-count">{loading?'Loading…':`${count} customer${count===1?'':'s'}`}</p></div>
   <div className="admin-customers-filters" role="search" aria-label="Filter customers">
    <label className="admin-customer-search"><Search aria-hidden="true"/><span className="sr-only">Search customers by name, mobile, email or customer ID</span><input value={search} onChange={event=>{setLoading(true);setPage(1);setSearch(event.target.value)}} placeholder="Search by name, mobile, email or customer ID..."/></label>
    <CustomersDateRangePicker from={from} to={to} onApply={(nextFrom,nextTo)=>{setLoading(true);setPage(1);setFrom(nextFrom);setTo(nextTo)}}/>
    <CustomersTypeDropdown value={type} onChange={value=>{setLoading(true);setPage(1);setType(value)}}/>
    {hasActiveFilters&&<button type="button" className="admin-customer-reset-filters" onClick={()=>{setLoading(true);setPage(1);setSearch('');setFrom('');setTo('');setType('')}}><RefreshCw aria-hidden="true"/>Reset Filters</button>}
   </div>
   <div className="admin-report-table-scroll admin-customers-table-scroll"><table className="admin-report-table admin-customers-table" aria-label="Customer directory"><thead><tr><th scope="col" aria-sort={sort==='name'?(direction==='asc'?'ascending':'descending'):'none'}><button type="button" onClick={()=>sortBy('name')}>Customer <ArrowUpDown aria-hidden="true"/></button></th><th scope="col">Mobile Number</th><th scope="col">Email</th><th scope="col" aria-sort={sort==='totalOrders'?(direction==='asc'?'ascending':'descending'):'none'}><button type="button" onClick={()=>sortBy('totalOrders')}>Total Orders <ArrowUpDown aria-hidden="true"/></button></th><th scope="col" aria-sort={sort==='totalAmountSpent'?(direction==='asc'?'ascending':'descending'):'none'}><button type="button" onClick={()=>sortBy('totalAmountSpent')}>Lifetime Spend <ArrowUpDown aria-hidden="true"/></button></th><th scope="col" aria-sort={sort==='latestOrderAt'?(direction==='asc'?'ascending':'descending'):'none'}><button type="button" onClick={()=>sortBy('latestOrderAt')}>Last Order <ArrowUpDown aria-hidden="true"/></button></th><th scope="col">Actions</th></tr></thead>
    <tbody>{!loading&&data?.customers.map(customer=>{
     const returning=Number(customer.totalOrders||0)>1
     const initials=(customer.name||'Customer').trim().split(/\s+/).slice(0,2).map(part=>part.charAt(0)).join('').toUpperCase()||'C'
     return <tr key={customer._id}><td data-label="Customer"><Link className="admin-customer-primary" to={`/admin/customers/${encodeURIComponent(customer._id)}`}><span className="admin-customer-avatar">{initials}</span><span><strong>{customer.name||'Customer'}</strong><small className={`admin-customer-type-badge ${returning?'is-returning':'is-new'}`}>{returning?'Returning Customer':'New Customer'}</small></span></Link></td><td data-label="Mobile Number">{customer.mobileNumber||'—'}</td><td data-label="Email">{customer.email||'—'}</td><td data-label="Total Orders">{Number(customer.totalOrders||0)}</td><td data-label="Lifetime Spend"><span className="admin-customer-money">{formatINR(Number(customer.totalAmountSpent||0))}</span></td><td data-label="Last Order">{adminDate(customer.latestOrderAt||customer.firstOrderAt||customer.createdAt)}</td><td data-label="Actions"><AdminCustomerActions customer={customer} open={openActionMenu===customer._id} onOpenChange={setOpenActionMenu}/></td></tr>
    })}
     {!loading&&!data?.customers.length&&<tr><td className="admin-report-empty" colSpan={7}>No customers match these filters.</td></tr>}
     {loading&&<tr><td className="admin-report-empty" colSpan={7}>Loading customer records…</td></tr>}
    </tbody></table></div>
   <footer className="admin-report-pagination admin-customers-pagination"><span>Showing {rangeStart}-{rangeEnd} of {count} customer{count===1?'':'s'}</span>{(data?.pages??1)>1&&<div><button type="button" aria-label="Previous page" disabled={currentPage<=1||loading} onClick={()=>{setLoading(true);setPage(current=>Math.max(1,current-1))}}><ChevronLeft aria-hidden="true"/></button><span className="admin-customers-page-number" aria-label={`Page ${currentPage} of ${data?.pages??1}`}>{currentPage}</span><button type="button" aria-label="Next page" disabled={currentPage>=(data?.pages??1)||loading} onClick={()=>{setLoading(true);setPage(current=>current+1)}}><ChevronRight aria-hidden="true"/></button></div>}</footer>
  </section>
 </section>
}
function AdminCustomerDetails(){
 const {notify}=useAdminToasts()
 const {id=''}=useParams()
 const navigate=useNavigate()
 const location=useLocation()
 const [customer,setCustomer]=useState<AdminCustomer|null>(null)
 const [orders,setOrders]=useState<CustomerOrder[]>([])
 const [loading,setLoading]=useState(true)
 const [saving,setSaving]=useState(false)
 const [error,setError]=useState('')
 const [contact,setContact]=useState({name:'',mobileNumber:'',email:''})
 const requestSequence=useRef(0)
 const load=useCallback(async()=>{
  const requestId=++requestSequence.current
  try{const response=await adminFetch(`/api/admin/customers/${encodeURIComponent(id)}`);const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Unable to load customer');if(requestId!==requestSequence.current)return;const record=data.customer as AdminCustomer;setError('');setCustomer(record);setContact({name:record.name||'',mobileNumber:record.mobileNumber||'',email:record.email||''});setOrders(Array.isArray(data.orders)?data.orders:[])}
  catch(reason){if(requestId===requestSequence.current)setError(reason instanceof Error?reason.message:'Unable to load customer')}
  finally{if(requestId===requestSequence.current)setLoading(false)}
 },[id])
 useEffect(()=>{const timer=window.setTimeout(()=>void load(),0);return()=>window.clearTimeout(timer)},[load])
 useEffect(()=>{if(location.hash==='#edit-contact'&&!loading)document.getElementById('edit-contact')?.scrollIntoView({behavior:'smooth',block:'start'})},[location.hash,loading])
 const saveContact=async(event:FormEvent)=>{event.preventDefault();setSaving(true);setError('');try{const response=await adminFetch(`/api/admin/customers/${encodeURIComponent(id)}`,{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(contact)});const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.error||'Unable to update customer');setCustomer(data as AdminCustomer);setContact({name:data.name||'',mobileNumber:data.mobileNumber||'',email:data.email||''});notify('success','Customer contact details updated. Historical orders were not changed.','Customer updated')}catch(reason){notify('error',reason instanceof Error?reason.message:'Unable to update customer.')}finally{setSaving(false)}}
 return <section className="admin-report-page admin-customer-detail-page">
  <header className="admin-report-header"><div><button type="button" className="admin-customer-back" onClick={()=>navigate('/admin/customers')}><ArrowLeft aria-hidden="true"/>Customers</button><p className="admin-page-eyebrow">CUSTOMER PROFILE</p><h1>{customer?.name||'Customer Details'}</h1><p>{customer?.mobileNumber||'Order history and contact information'}</p></div>{customer&&<span className="admin-customer-id">ID {customer._id}</span>}</header>
  {error&&<div className="admin-report-error" role="alert"><CircleAlert aria-hidden="true"/><span>{error}</span><button type="button" onClick={()=>{setLoading(true);void load()}}>Retry</button></div>}
  {loading?<div className="admin-report-table-card admin-report-loading">Loading customer profile…</div>:customer&&<>
   {customer.needsReview&&<div className="admin-report-warning"><CircleAlert aria-hidden="true"/><span>Customer records need review: {(customer.reviewFlags||[]).join('; ')||'Some historical order details do not match this profile.'}</span></div>}
   <div className="admin-customer-stats"><article><span>Total orders</span><strong>{Number(customer.totalOrders||0)}</strong></article><article><span>Completed orders</span><strong>{Number(customer.completedOrders||0)}</strong></article><article><span>Lifetime spend</span><strong>{formatINR(Number(customer.totalAmountSpent||0))}</strong></article><article><span>Latest order</span><strong>{adminDate(customer.latestOrderAt)}</strong></article></div>
   <div className="admin-customer-detail-grid">
    <form id="edit-contact" className="admin-report-table-card admin-customer-edit-form" onSubmit={event=>void saveContact(event)}><div className="admin-report-table-heading"><div><h2>Contact Information</h2><p>Update future contact details without rewriting order snapshots.</p></div><UserRound aria-hidden="true"/></div><label>Customer name<input required minLength={2} maxLength={160} value={contact.name} onChange={event=>setContact(current=>({...current,name:event.target.value}))}/></label><label>Mobile number<input required type="tel" autoComplete="tel" value={contact.mobileNumber} onChange={event=>setContact(current=>({...current,mobileNumber:event.target.value}))}/></label><label>Email address<input type="email" autoComplete="email" value={contact.email} onChange={event=>setContact(current=>({...current,email:event.target.value}))}/></label><button type="submit" className="admin-primary-button" disabled={saving}>{saving?<><RefreshCw className="spinning" aria-hidden="true"/>Saving…</>:<><Save aria-hidden="true"/>Save contact details</>}</button></form>
    <section className="admin-report-table-card admin-customer-addresses"><div className="admin-report-table-heading"><div><h2>Saved Addresses</h2><p>Address information from the customer profile.</p></div><MapPin aria-hidden="true"/></div>{customer.addresses?.length?<ul>{customer.addresses.map((address,index)=><li key={index}>{Object.values(address).filter(value=>typeof value==='string'&&value.trim()).join(', ')}</li>)}</ul>:<p className="admin-customer-no-address">No saved profile addresses.</p>}<p className="admin-customer-note">Addresses recorded on past orders remain unchanged in their order snapshots.</p></section>
   </div>
   <div className="admin-report-table-card admin-customer-order-history"><div className="admin-report-table-heading"><div><h2>Order History</h2><p>{orders.length} linked order{orders.length===1?'':'s'}</p></div><ShoppingBag aria-hidden="true"/></div><div className="admin-report-table-scroll"><table className="admin-report-table"><thead><tr><th>Order</th><th>Date</th><th>Items</th><th>Status</th><th>Payment</th><th>Total</th><th/></tr></thead><tbody>{orders.map(order=><tr key={order._id}><td><Link className="admin-customer-order-link" to={`/admin/orders/${encodeURIComponent(order.orderNumber||order._id)}`}>{getOrderDisplayNumber(order)}</Link></td><td>{adminDate(order.createdAt)}</td><td>{(order.items||[]).map(item=>`${item.name||'Item'} × ${Number(item.quantity||0)}`).join(', ')||'—'}</td><td><span className="admin-report-status">{order.orderStatus||'—'}</span></td><td>{order.paymentStatus||'—'}</td><td>{formatINR(Number(order.total||0))}</td><td><Link to={`/admin/orders/${encodeURIComponent(order.orderNumber||order._id)}`} aria-label="Open order"><ChevronRight aria-hidden="true"/></Link></td></tr>)}{!orders.length&&<tr><td className="admin-report-empty" colSpan={7}>No linked order records found.</td></tr>}</tbody></table></div></div>
  </>}
 </section>
}
type ReportFilters={from:string;to:string;category:string;product:string;orderStatus:string;paymentStatus:string;paymentMethod:string}
const indiaDateParts=(date:Date)=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);return`${parts.find(part=>part.type==='year')?.value}-${parts.find(part=>part.type==='month')?.value}-${parts.find(part=>part.type==='day')?.value}`}
const indiaToday=()=>indiaDateParts(new Date())
const daysBefore=(date:string,days:number)=>{const [year,month,day]=date.split('-').map(Number);return indiaDateParts(new Date(Date.UTC(year,month-1,day-days,6)))}
type ReportSelectOption={value:string;label:string}
function ReportFilterSelect({label,value,options,onChange}:{label:string;value:string;options:ReportSelectOption[];onChange:(value:string)=>void}){
 const [open,setOpen]=useState(false)
 const selectedIndex=Math.max(0,options.findIndex(option=>option.value===value))
 const [activeIndex,setActiveIndex]=useState(selectedIndex)
 const selectedOption=options[selectedIndex]
 const id=useId()
 const rootRef=useRef<HTMLDivElement|null>(null)
 const triggerRef=useRef<HTMLButtonElement|null>(null)
 const optionRefs=useRef<Array<HTMLButtonElement|null>>([])
 useEffect(()=>{
  if(!open)return
  const closeOutside=(event:PointerEvent)=>{if(event.target instanceof Node&&!rootRef.current?.contains(event.target))setOpen(false)}
  document.addEventListener('pointerdown',closeOutside)
  return()=>document.removeEventListener('pointerdown',closeOutside)
 },[open])
 useEffect(()=>{if(open)optionRefs.current[activeIndex]?.focus()},[open,activeIndex])
 const selectOption=(index:number)=>{
  const option=options[index]
  if(!option)return
  onChange(option.value)
  setActiveIndex(index)
  setOpen(false)
  triggerRef.current?.focus()
 }
 const openMenu=(index=selectedIndex)=>{setActiveIndex(index);setOpen(true)}
 const handleTriggerKeyDown=(event:React.KeyboardEvent<HTMLButtonElement>)=>{
  if(event.key==='ArrowDown'||event.key==='ArrowUp'||event.key==='Enter'||event.key===' '){
   event.preventDefault()
   if(!open)openMenu(event.key==='ArrowUp'?options.length-1:selectedIndex)
   else optionRefs.current[activeIndex]?.focus()
  }else if(event.key==='Escape'&&open){
   event.preventDefault()
   setOpen(false)
  }
 }
 const handleMenuKeyDown=(event:React.KeyboardEvent<HTMLDivElement>)=>{
  if(event.key==='Escape'){event.preventDefault();setOpen(false);triggerRef.current?.focus();return}
  let nextIndex:number
  if(event.key==='ArrowDown')nextIndex=(activeIndex+1)%options.length
  else if(event.key==='ArrowUp')nextIndex=(activeIndex-1+options.length)%options.length
  else if(event.key==='Home')nextIndex=0
  else if(event.key==='End')nextIndex=options.length-1
  else if(event.key==='Enter'||event.key===' '){event.preventDefault();selectOption(activeIndex);return}
  else return
  event.preventDefault()
  setActiveIndex(nextIndex)
  optionRefs.current[nextIndex]?.focus()
 }
 return <div className="admin-report-select" ref={rootRef}>
  <button ref={triggerRef} type="button" className="admin-report-select-trigger" aria-label={`${label}: ${selectedOption?.label||''}`} aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={()=>open?setOpen(false):openMenu()} onKeyDown={handleTriggerKeyDown}><span>{selectedOption?.label||label}</span><ChevronDown aria-hidden="true"/></button>
  {open&&<div id={id} className="admin-report-select-menu" role="menu" aria-label={label} onKeyDown={handleMenuKeyDown}>
   {options.map((option,index)=><button key={`${option.value}-${option.label}`} ref={element=>{optionRefs.current[index]=element}} type="button" role="menuitemradio" aria-checked={option.value===value} tabIndex={activeIndex===index?0:-1} className={`admin-report-select-option${option.value===value?' is-selected':''}`} onFocus={()=>setActiveIndex(index)} onClick={()=>selectOption(index)}>{option.label}{option.value===value&&<Check aria-hidden="true"/>}</button>)}
  </div>}
 </div>
}
type ReportCatalogProduct={_id:string;name:string;category?:string;images?:Array<{url?:string;key?:string;isMain?:boolean}>}
const REPORT_QUICK_RANGES:ReportSelectOption[]=[{value:'7d',label:'7 Days'},{value:'30d',label:'30 Days'},{value:'90d',label:'90 Days'},{value:'1y',label:'1 Year'},{value:'custom',label:'Custom Range'}]
const REPORT_ORDER_STATUSES=['Pending','Confirmed','Processing','Packed','Shipped','Delivered','Cancelled']
const REPORT_PAYMENT_STATUSES=['Pending','Paid','Collected','Failed','Expired','Refunded']
function reportQuickRangeDates(value:string,today:string):{from:string;to:string}{
 const days=value==='7d'?6:value==='90d'?89:value==='1y'?364:29
 return{from:daysBefore(today,days),to:today}
}
function AdminReports(){
 const {notify}=useAdminToasts()
 const today=indiaToday()
 const initialFilters:ReportFilters={...reportQuickRangeDates('30d',today),category:'',product:'',orderStatus:'',paymentStatus:'',paymentMethod:''}
 const [filters,setFilters]=useState<ReportFilters>(initialFilters)
 const [quickRange,setQuickRange]=useState('30d')
 const [applied,setApplied]=useState({...initialFilters})
 const [report,setReport]=useState<any>(null)
 const [catalogProducts,setCatalogProducts]=useState<ReportCatalogProduct[]>([])
 const [loading,setLoading]=useState(true)
 const [error,setError]=useState('')
 const [advancedOpen,setAdvancedOpen]=useState(false)
 const [hoveredTrendPoint,setHoveredTrendPoint]=useState<{label:string;value:number;x:number;y:number}|null>(null)
 const exportMenuRef=useRef<HTMLDetailsElement|null>(null)
 const requestSequence=useRef(0)
 const load=useCallback(async()=>{
  const requestId=++requestSequence.current
  const query=new URLSearchParams()
  Object.entries(applied).forEach(([key,value])=>{if(value)query.set(key,value)})
  try{
   const response=await adminFetch(`/api/admin/reports/sales?${query}`)
   const data=await response.json().catch(()=>({}))
   if(!response.ok)throw new Error(data.error||'Unable to load report')
   if(requestId!==requestSequence.current)return
   setError('');setReport(data)
  }catch(reason){
   if(requestId===requestSequence.current){
    const message=reason instanceof Error?reason.message:'Unable to load report.'
    setError(message)
    notify('error',message,'Report unavailable')
   }
  }finally{if(requestId===requestSequence.current)setLoading(false)}
 },[applied,notify])
 useEffect(()=>{const timer=window.setTimeout(()=>void load(),0);return()=>window.clearTimeout(timer)},[load])
 useEffect(()=>{
  let active=true
  void(async()=>{
   try{
    const response=await adminFetch('/api/admin/products')
    const data=await response.json().catch(()=>null)
    if(!response.ok)throw new Error(typeof data?.error==='string'?data.error:'Unable to load product details for report filters.')
    if(!Array.isArray(data))throw new Error('The product catalogue response is invalid.')
    if(active)setCatalogProducts(data as ReportCatalogProduct[])
   }catch(reason){
    if(active){
     const message=reason instanceof Error?reason.message:'Unable to load product details for reports.'
     notify('warning',`${message} Product thumbnails or category options may be unavailable.`)
    }
   }
  })()
  return()=>{active=false}
 },[notify])
 useEffect(()=>{
  const closeExportMenu=(event:PointerEvent)=>{if(event.target instanceof Node&&!exportMenuRef.current?.contains(event.target)&&exportMenuRef.current)exportMenuRef.current.open=false}
  document.addEventListener('pointerdown',closeExportMenu)
  return()=>document.removeEventListener('pointerdown',closeExportMenu)
 },[])
 useEffect(()=>{
  if(!advancedOpen)return
  const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape')setAdvancedOpen(false)}
  document.addEventListener('keydown',closeOnEscape)
  return()=>document.removeEventListener('keydown',closeOnEscape)
 },[advancedOpen])
 const updateFilter=(key:keyof ReportFilters,value:string)=>setFilters(current=>({...current,[key]:value}))
 const changeQuickRange=(value:string)=>{
  setQuickRange(value)
  if(value==='custom'){setAdvancedOpen(true);return}
  const nextFilters={...filters,...reportQuickRangeDates(value,today)}
  setFilters(nextFilters);setError('');setLoading(true);setApplied(nextFilters)
 }
 const applyFilters=(event:FormEvent)=>{
  event.preventDefault()
  if(filters.from&&filters.to&&filters.from>filters.to){notify('error','The start date must be on or before the end date.','Invalid date range');return}
  setError('');setLoading(true);setApplied({...filters});setAdvancedOpen(false)
 }
 const resetFilters=()=>{
  const nextFilters:ReportFilters={...reportQuickRangeDates('30d',today),category:'',product:'',orderStatus:'',paymentStatus:'',paymentMethod:''}
  setQuickRange('30d');setFilters(nextFilters);setError('');setLoading(true);setApplied(nextFilters);setAdvancedOpen(false)
 }
 const productForName=(name:string)=>catalogProducts.find(product=>product.name.toLowerCase()===name.toLowerCase())
 const imageForProduct=(product?:ReportCatalogProduct)=>{
  const image=product?.images?.find(item=>item.isMain)||product?.images?.[0]
  return image?.url||(image?.key?`/api/images/${image.key}`:'')
 }
 const rows:Array<any>=report?.rows||[]
 const summary=report?.summary||{}
 const salesCharts=report?.charts
 const categoryOptions:ReportSelectOption[]=[{value:'',label:'All Categories'},...Array.from(new Set(catalogProducts.map(product=>String(product.category||'').trim()).filter(Boolean))).sort((left,right)=>left.localeCompare(right)).map(category=>({value:category,label:category}))]
 const advancedFilterCount=[quickRange==='custom'&&(filters.from||filters.to),filters.orderStatus,filters.paymentStatus,filters.paymentMethod].filter(Boolean).length
 const reportRows:Array<Record<string,unknown>>=rows.map((row:any)=>({OrderID:row.orderId,OrderDate:row.orderDate,Customer:row.customerName,Product:row.productName,Quantity:row.quantity,GrossAmount:row.originalAmount,Discount:row.discount,ShippingCharge:row.shippingCharge,NetProductAmount:row.netProductAmount,PaymentStatus:row.paymentStatus,OrderStatus:row.orderStatus}))
 const exportReport=async(format:'csv'|'xlsx'|'pdf')=>{
  if(!reportRows.length)return
  const prefix='nila-sales-report'
  try{
   if(format==='csv')downloadCsv(`${prefix}.csv`,reportRows)
   else if(format==='xlsx')downloadXlsx(`${prefix}.xlsx`,'Sales',reportRows)
   else await downloadPdf('Sales Report',`${prefix}.pdf`,reportRows)
   notify('success','Sales report exported.')
  }catch(reason){notify('error',reason instanceof Error?reason.message:'Unable to export report.')}
 }
 const handleExport=(format:'csv'|'xlsx'|'pdf')=>{if(exportMenuRef.current)exportMenuRef.current.open=false;void exportReport(format)}
 type ReportTrendPoint={date?:string;month?:string;value:number}
 const rangeFrom=String(report?.range?.from||applied.from)
 const rangeTo=String(report?.range?.to||applied.to)
 const rangeDays=Math.max(0,(Date.parse(`${rangeTo}T12:00:00Z`)-Date.parse(`${rangeFrom}T12:00:00Z`))/86400000)
 const monthlyTrend=rangeDays>180
 const chartPoints:ReportTrendPoint[]=(monthlyTrend?salesCharts?.monthlySales:salesCharts?.dailySales)||[]
 const chartTop=Math.max(1,...chartPoints.map(point=>Number(point.value||0)))
 const chartBase=190,chartTopY=20,chartLeft=58,chartRight=710
 const plotPoints=chartPoints.map((point,index)=>({x:chartPoints.length<=1?(chartLeft+chartRight)/2:chartLeft+index*(chartRight-chartLeft)/(chartPoints.length-1),y:chartBase-(Number(point.value||0)/chartTop)*(chartBase-chartTopY),point}))
 const trendLinePath=plotPoints.map((point,index)=>`${index?'L':'M'} ${point.x} ${point.y}`).join(' ')
 const trendAreaPath=plotPoints.length?`${trendLinePath} L ${plotPoints[plotPoints.length-1].x} ${chartBase} L ${plotPoints[0].x} ${chartBase} Z`:''
 const trendAxisLabel=(point:ReportTrendPoint)=>{
  if(point.month){const [year,month]=point.month.split('-').map(Number);return new Intl.DateTimeFormat('en-IN',{month:'short',timeZone:'UTC'}).format(new Date(Date.UTC(year,month-1,1)))}
  const date=String(point.date||'')
  return date?new Intl.DateTimeFormat('en-IN',{day:'2-digit',month:'short',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`)):''
 }
 const trendFullDate=(point:ReportTrendPoint)=>{
  const date=point.month?`${point.month}-01`:point.date
  return date?new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(`${date}T12:00:00Z`)):''
 }
 const statusCounts=new Map<string,number>((salesCharts?.orderStatuses||[]).map((item:any)=>[String(item.label||'').toLowerCase(),Number(item.value||0)]))
 const orderBreakdown=[
  {label:'Pending',key:'pending',value:statusCounts.get('pending')||0},
  {label:'Confirmed',key:'confirmed',value:statusCounts.get('confirmed')||0},
  {label:'Shipped',key:'shipped',value:statusCounts.get('shipped')||0},
  {label:'Delivered',key:'delivered',value:statusCounts.get('delivered')||0},
  {label:'Cancelled',key:'cancelled',value:statusCounts.get('cancelled')||0},
  {label:'Other statuses',key:'other',value:(salesCharts?.orderStatuses||[]).filter((item:any)=>!['pending','confirmed','shipped','delivered','cancelled'].includes(String(item.label||'').toLowerCase())).reduce((sum:number,item:any)=>sum+Number(item.value||0),0)}
 ].filter(item=>item.value>0||['Pending','Confirmed','Shipped','Delivered','Cancelled'].includes(item.label))
 const totalOrderStatuses=Math.max(1,Number(summary.totalOrders||0))
 const salesSummaryRows=[
  {icon:<Truck aria-hidden="true"/>,label:'Shipping charges (booked orders)',value:formatINR(Number(summary.shippingRevenue||0))},
  {icon:<BadgeCheck aria-hidden="true"/>,label:'Payments received (after refunds)',value:formatINR(Number(summary.totalCollectedRevenue||0))},
  {icon:<Clock3 aria-hidden="true"/>,label:'Pending payments',value:formatINR(Number(summary.pendingPayments||0))},
  {icon:<RefreshCw aria-hidden="true"/>,label:'Refunds recorded',value:formatINR(Number(summary.refunds||0))},
  {icon:<Package aria-hidden="true"/>,label:'Products sold (paid, non-cancelled orders)',value:`${Number(summary.productsSold||0)} units`},
  {icon:<X aria-hidden="true"/>,label:'Cancelled orders',value:String(summary.cancelledOrders||0)},
  {icon:<ShoppingCart aria-hidden="true"/>,label:'Booked order value (incl. shipping)',value:formatINR(Number(summary.bookedOrderValue||0))}
 ]
 const summaryMetrics=[
  {label:'Gross product value',note:'Before discounts · booked orders',value:formatINR(Number(summary.grossSales||0)),icon:<CircleDollarSign aria-hidden="true"/>,tone:'brown'},
  {label:'Discounts',note:'On booked orders',value:formatINR(Number(summary.totalDiscounts||0)),icon:<Tag aria-hidden="true"/>,tone:'amber'},
  {label:'Net product value',note:'Booked orders after discount',value:formatINR(Number(summary.netProductSales||0)),icon:<ChartNoAxesCombined aria-hidden="true"/>,tone:'green'},
  {label:'Total orders',note:'Matching current filters',value:String(summary.totalOrders||0),icon:<ShoppingBag aria-hidden="true"/>,tone:'blue'}
 ]
 const exportDropdown=<details className="admin-report-export-dropdown" ref={exportMenuRef}><summary aria-label="Export report"><Download aria-hidden="true"/><span>Export</span><ChevronDown aria-hidden="true"/></summary><div role="menu" aria-label="Export report">{([['csv','CSV'],['xlsx','Excel'],['pdf','PDF']] as const).map(([format,label])=><button key={format} type="button" role="menuitem" disabled={loading||!reportRows.length} onClick={()=>handleExport(format)}>{format==='csv'?<Download aria-hidden="true"/>:format==='xlsx'?<FileSpreadsheet aria-hidden="true"/>:<FileText aria-hidden="true"/>}{label}</button>)}</div></details>
 return <section className="admin-report-page admin-reports-page">
  <header className="admin-report-header admin-reports-header"><div><h1>Reports &amp; Analytics</h1><p>Understand your business performance.</p></div>{exportDropdown}</header>
  <form className="admin-report-toolbar" onSubmit={applyFilters}>
   <div className="admin-report-toolbar-date"><ReportFilterSelect label="Date range" value={quickRange} options={REPORT_QUICK_RANGES} onChange={changeQuickRange}/></div>
   <div className="admin-report-toolbar-category"><ReportFilterSelect label="Category" value={filters.category} options={categoryOptions} onChange={value=>updateFilter('category',value)}/></div>
   <label className="admin-report-toolbar-search"><Search aria-hidden="true"/><span className="sr-only">Product or SKU search</span><input value={filters.product} onChange={event=>updateFilter('product',event.target.value)} placeholder="Product / SKU"/></label>
   <button type="button" className="admin-report-more-button" aria-expanded={advancedOpen} onClick={()=>setAdvancedOpen(open=>!open)}><FilterX aria-hidden="true"/>More Filters{advancedFilterCount>0&&<span>{advancedFilterCount}</span>}</button>
   {advancedOpen&&<div className="admin-report-advanced-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)setAdvancedOpen(false)}}>
    <section className="admin-report-advanced-panel" role="dialog" aria-modal="true" aria-labelledby="admin-report-advanced-title">
     <header><h2 id="admin-report-advanced-title">More Filters</h2><button type="button" aria-label="Close filters" onClick={()=>setAdvancedOpen(false)}><X aria-hidden="true"/></button></header>
     <div className="admin-report-advanced-fields">
      {quickRange==='custom'&&<div className="admin-report-advanced-dates"><label>From<input type="date" aria-label="From date" value={filters.from} max={filters.to||undefined} onChange={event=>updateFilter('from',event.target.value)}/></label><label>To<input type="date" aria-label="To date" value={filters.to} min={filters.from||undefined} onChange={event=>updateFilter('to',event.target.value)}/></label></div>}
      <label>Order Status<ReportFilterSelect label="Order status" value={filters.orderStatus} options={[{value:'',label:'All order statuses'},...REPORT_ORDER_STATUSES.map(value=>({value,label:value}))]} onChange={value=>updateFilter('orderStatus',value)}/></label>
      <label>Payment Status<ReportFilterSelect label="Payment status" value={filters.paymentStatus} options={[{value:'',label:'All payment statuses'},...REPORT_PAYMENT_STATUSES.map(value=>({value,label:value}))]} onChange={value=>updateFilter('paymentStatus',value)}/></label>
      <label>Payment Method<ReportFilterSelect label="Payment method" value={filters.paymentMethod} options={[{value:'',label:'All payment methods'},{value:'ONLINE',label:'Pay Online'},{value:'COD',label:'Cash on Delivery · historical'}]} onChange={value=>updateFilter('paymentMethod',value)}/></label>
     </div>
     <footer><button type="button" className="admin-report-reset-button" onClick={resetFilters}><RefreshCw aria-hidden="true"/>Reset Filters</button><button type="submit" className="admin-primary-button" disabled={loading}><FilterX aria-hidden="true"/>Apply Filters</button></footer>
    </section>
   </div>}
  </form>
  <div className="admin-report-kpis admin-reports-metrics">{summaryMetrics.map(metric=><article key={metric.label}><span className={`admin-report-metric-icon is-${metric.tone}`}>{metric.icon}</span><div><span>{metric.label}</span><strong className="admin-report-number">{loading?'…':report?metric.value:'—'}</strong><small>{metric.note}</small></div></article>)}</div>
   <p className="admin-report-financial-note">Booked product totals include unpaid, non-cancelled orders; paid-sales trends and rankings exclude cancelled orders. Failed and expired payments are excluded. Payments received are collected totals after refunds, including unreversed receipts from cancelled orders.</p>
   <div className="admin-report-overview-grid">
    <section className="admin-report-panel admin-report-performance">
     <header className="admin-report-panel-heading"><div><h2><ChartNoAxesCombined aria-hidden="true"/>Sales Performance</h2><p>Paid-order product sales before refunds · {rangeFrom} to {rangeTo}</p></div><span className="admin-report-live-label">Actual data</span></header>
     {plotPoints.length?<div className="admin-report-trend-chart" onMouseLeave={()=>setHoveredTrendPoint(null)}>
      <svg viewBox="0 0 740 240" role="img" aria-label="Paid-order product sales trend">
       <defs><linearGradient id="report-sales-area" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#99623E" stopOpacity=".19"/><stop offset="100%" stopColor="#99623E" stopOpacity=".01"/></linearGradient></defs>
       {[0,.25,.5,.75,1].map(ratio=>{const y=chartBase-ratio*(chartBase-chartTopY);return <g key={ratio}><line x1={chartLeft} x2={chartRight} y1={y} y2={y}/><text x={chartLeft-8} y={y+4} textAnchor="end">{formatINR(Math.round(chartTop*ratio))}</text></g>})}
       {trendAreaPath&&<path className="admin-report-trend-area" d={trendAreaPath}/>}<path className="admin-report-trend-line" d={trendLinePath}/>
       {plotPoints.map((point,index)=>{const label=trendFullDate(point.point);const tooltipPoint={label,value:Number(point.point.value||0),x:Math.min(88,Math.max(12,point.x/740*100)),y:Math.max(20,point.y/240*100)};return <circle key={`${point.point.date||point.point.month}-${index}`} cx={point.x} cy={point.y} r="4" tabIndex={0} aria-label={`${label}: ${formatINR(tooltipPoint.value)}`} onMouseEnter={()=>setHoveredTrendPoint(tooltipPoint)} onFocus={()=>setHoveredTrendPoint(tooltipPoint)} onBlur={()=>setHoveredTrendPoint(null)} onClick={()=>setHoveredTrendPoint(tooltipPoint)}/>})}
       {plotPoints.filter((_,index)=>index===0||index===plotPoints.length-1||index===Math.floor((plotPoints.length-1)/2)).map((point,index)=><text key={`axis-${point.point.date||point.point.month}`} x={point.x} y="222" textAnchor={index===0?'start':index===plotPoints.length-1?'end':'middle'}>{trendAxisLabel(point.point)}</text>)}
      </svg>
      {hoveredTrendPoint&&<div className="admin-report-trend-tooltip" style={{left:`${hoveredTrendPoint.x}%`,top:`${hoveredTrendPoint.y}%`}}><strong>{hoveredTrendPoint.label}</strong><span>{formatINR(hoveredTrendPoint.value)}</span></div>}
      <div className="admin-report-chart-axis-labels"><span>Date</span><span>Product sales (₹)</span></div>
     </div>:<div className="admin-report-compact-empty"><ChartNoAxesCombined aria-hidden="true"/><span>{error?'Report data is unavailable. Use refresh to try again.':'No paid sales recorded for this period.'}</span></div>}
    </section>
    <section className="admin-report-panel admin-report-order-breakdown">
     <header className="admin-report-panel-heading"><div><h2><Layers aria-hidden="true"/>Order Breakdown</h2><p>Order status summary</p></div></header>
     <div className="admin-report-breakdown-total"><strong className="admin-report-number">{loading?'…':Number(summary.totalOrders||0)}</strong><span>Total orders</span></div>
     <ul>{orderBreakdown.map(item=><li key={item.key}><span className={`admin-report-status-dot is-${item.key}`}/><span>{item.label}</span><div className="admin-report-status-track"><i style={{width:`${Math.min(100,item.value/totalOrderStatuses*100)}%`}}/></div><strong className="admin-report-number">{item.value}</strong></li>)}</ul>
    </section>
   </div>
   <div className="admin-report-secondary-grid">
    <section className="admin-report-panel admin-report-products">
     <header className="admin-report-panel-heading"><div><h2><Package aria-hidden="true"/>Top Selling Products</h2><p>Ranked by units in paid orders</p></div><Link to="/admin/products">View All<ChevronRight aria-hidden="true"/></Link></header>
     {salesCharts?.bestProducts?.length?<ol>{salesCharts.bestProducts.slice(0,5).map((item:any,index:number)=>{const product=productForName(String(item.name||''));const image=imageForProduct(product);return <li key={`${item.name}-${index}`}><span className="admin-report-product-rank">{index+1}</span><span className="admin-report-product-thumb">{image?<img src={image} alt="" loading="lazy"/>:<Package aria-hidden="true"/>}</span><span className="admin-report-product-copy"><strong title={item.name}>{item.name}</strong><small>{Number(item.quantity||0)} {Number(item.quantity||0)===1?'unit':'units'} sold</small></span><strong className="admin-report-product-revenue admin-report-number">{formatINR(Number(item.amount||0))}</strong></li>})}</ol>:<div className="admin-report-compact-empty"><Package aria-hidden="true"/><span>No product sales recorded for this period.</span></div>}
    </section>
    <section className="admin-report-panel admin-report-sales-summary">
     <header className="admin-report-panel-heading"><div><h2><Layers aria-hidden="true"/>Sales Summary</h2><p>Collected and order-level measures</p></div></header>
     <dl>{salesSummaryRows.map(row=><div key={row.label}><dt>{row.icon}{row.label}</dt><dd className="admin-report-number">{loading?'…':report?row.value:'—'}</dd></div>)}</dl>
    </section>
   </div>
 </section>
}
function AdminRoutes(){
 const location=useLocation()
 const {status,retry}=useAdminAuth()
 const isLogin=location.pathname==='/admin/login'
 const searchParams=new URLSearchParams(location.search)
 const requestedLoginReturnTo=searchParams.get('returnTo')
 if(status==='checking')return <main className="admin-login"><p>Checking administrator access…</p></main>
 if(status==='error')return <main className="admin-login"><div><p>Unable to verify administrator access.</p><button className="button" type="button" onClick={retry}>Try again</button></div></main>
 if(status==='forbidden')return <main className="admin-login"><div><p>Cloudflare Access could not verify this administrator request.</p><button className="button" type="button" onClick={retry}>Try again</button></div></main>
 if(status==='unauthenticated'&&!isLogin)return <Navigate to="/admin/login" state={{returnTo:`${location.pathname}${location.search}${location.hash}`}} replace/>
 if(status==='unauthenticated'&&isLogin)return <Login/>
 if(isLogin)return <Navigate to={safeAdminDestination(requestedLoginReturnTo)} replace/>
 return <AdminShell><Routes><Route path="" element={<Dashboard/>}/><Route path="products" element={<Products/>}><Route path="new" element={<ProductForm/>}/><Route path=":id/edit" element={<ProductForm/>}/></Route><Route path="orders" element={<Orders/>}/><Route path="orders/:id" element={<OrderDetail/>}/><Route path="customers" element={<AdminCustomers/>}/><Route path="customers/:id" element={<AdminCustomerDetails key={location.pathname}/>}/><Route path="reports" element={<AdminReports/>}/><Route path="settings" element={<AdminSettings/>}/><Route path="*" element={<Navigate to="/admin" replace/>}/></Routes></AdminShell>
}

export default function Admin(){return <AdminToastProvider><AdminAuthProvider><AdminRoutes/></AdminAuthProvider></AdminToastProvider>}


