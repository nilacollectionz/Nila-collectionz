import { Link, NavLink, Route, Routes, useNavigate, useParams, useLocation, useSearchParams } from 'react-router-dom'
import { ShoppingCart, Search, Home as HomeIcon, LayoutGrid, Info, Phone, Mail, MapPin, Trash2, LockKeyhole, MessageCircle, CreditCard, Truck, ArrowDownUp, ChevronDown, Check, X, ArrowRight, ShoppingBag, Bell, Minus, Plus, Maximize2, Shirt, Flower2, Leaf, ChevronRight, Video } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { DEFAULT_BANNER_SLIDES, type BannerSlide } from './banner-slides'
import { COLLECTION_CATEGORIES, normalizeCategoryImages, type CategoryImage } from './collection-categories'
import GlobalSearch from './GlobalSearch'
import { isIndianState, isStCourierAvailableInState } from './indian-states'
import { normalizeIndianMobile } from './indian-mobile'
import SearchableStateDropdown from './SearchableStateDropdown'
import { normalizeProductSearchQuery, productMatchesSearch } from './product-search'
import './App.css'
import Admin from './Admin'
import { AdminToastProvider } from './AdminToasts'
import { useAdminToasts } from './useAdminToasts'
import PolicyPage from './PolicyPage'
import { DEFAULT_POLICY_SUPPORT, POLICY_IDS, POLICY_VERSION, type PolicySupportSettings } from './policy-content'
import { ProductDescription } from './ProductDescription'
import { getOrderDisplayNumber } from './order-numbers'
import { updateStorefrontSeo } from './seo'

export type Product = { _id:string; name:string; slug:string; sku:string; description:string; price:number; originalPrice?:number; stockQuantity:number; color?:string; category?:string; fabricDetails?:string; careInstructions?:string; images:{url:string;alt:string;isMain:boolean;position:number}[]; isFeatured:boolean; isActive:boolean; createdAt:string }
export type CartItem = { product:Product; quantity:number }

const STORE_WHATSAPP_URL='https://wa.me/916379582789?text=Hi%20Nila%20Collectionz!%20I%20would%20like%20to%20know%20more%20about%20your%20saree%20collections.'
const STORE_INSTAGRAM_URL='https://www.instagram.com/nilacollectionz?cnvx=dmxsb21kZjM3cTYx'
const STORE_FACEBOOK_URL='https://www.facebook.com/share/1FAt8WBbAL/'

const formatINR = (value:number) => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(value)
const readCart=():CartItem[]=>{try{return JSON.parse(localStorage.getItem('nila-cart')||'[]')}catch{return[]}}
const productImageAlt=(product:Product,alt?:string)=>alt?.trim()||[product.name,product.fabricDetails,product.color].filter(Boolean).join(' · ')

function FacebookIcon(){return <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073c0 6.02 4.388 11.016 10.125 11.87v-8.388H7.078v-3.482h3.047V9.417c0-3.01 1.792-4.669 4.533-4.669 1.312 0 2.686.236 2.686.236v2.976h-1.514c-1.491 0-1.956.931-1.956 1.887v2.226h3.328l-.532 3.482h-2.796v8.388C19.612 23.089 24 18.093 24 12.073Z"/></svg>}

function Header({cartCount,searchOpen,onOpenSearch}:{cartCount:number;searchOpen:boolean;onOpenSearch:()=>void}){
 const location=useLocation()
 const pageClass=['/privacy-policy','/terms-and-conditions','/refund-and-cancellation-policy','/shipping-and-delivery-policy'].includes(location.pathname)?' policy-header-page':location.pathname==='/cart'||location.pathname.startsWith('/about')||location.pathname.startsWith('/contact')?' cart-header-page':location.pathname.startsWith('/collections')?' collections-header-page':location.pathname==='/checkout'?' checkout-header-page':location.pathname.startsWith('/products/')?' product-header-page':''
 return <header className={`header${pageClass}`}><div className="header-inner"><Link className="brand" to="/"><img className="brand-full-logo" src="/nila-collectionz-brand.png" alt="Nila Collectionz"/></Link><nav className="nav" aria-label="Main navigation"><NavLink to="/">Home</NavLink><NavLink to="/collections">All Collections</NavLink><NavLink to="/about">About</NavLink><NavLink to="/contact">Contact Us</NavLink></nav><div className="header-actions"><button type="button" className="header-search-trigger" aria-label="Search" aria-haspopup="dialog" aria-expanded={searchOpen} aria-controls="global-search-dialog" onClick={onOpenSearch}><Search/></button><Link to="/cart" className="cart-link" aria-label="Cart"><ShoppingCart/><b><span className="cart-numeric">{cartCount}</span></b></Link></div></div></header>
}

function MobileBottomNav({cartCount}:{cartCount:number}){const location=useLocation();const activeIndex=location.pathname==='/'?0:location.pathname.startsWith('/collections')||location.pathname.startsWith('/products/')?1:location.pathname==='/about'?2:location.pathname==='/contact'?3:location.pathname==='/cart'||location.pathname==='/checkout'?4:-1;return <nav className="mobile-bottom-nav" aria-label="Mobile navigation" data-active-index={activeIndex}><NavLink to="/" end className={({isActive})=>`mobile-bottom-link${isActive?' active':''}`}><HomeIcon aria-hidden="true"/><span>Home</span></NavLink><NavLink to="/collections" className={({isActive})=>`mobile-bottom-link${isActive||location.pathname.startsWith('/products/')?' active':''}`}><LayoutGrid aria-hidden="true"/><span>All Collections</span></NavLink><NavLink to="/about" className={({isActive})=>`mobile-bottom-link${isActive?' active':''}`}><Info aria-hidden="true"/><span>About</span></NavLink><NavLink to="/contact" className={({isActive})=>`mobile-bottom-link${isActive?' active':''}`}><Phone aria-hidden="true"/><span>Contact Us</span></NavLink><NavLink to="/cart" className={({isActive})=>`mobile-bottom-link${isActive||location.pathname==='/checkout'?' active':''}`}><span className="mobile-cart-icon"><ShoppingCart aria-hidden="true"/>{cartCount>0&&<b><span className="cart-numeric">{cartCount}</span></b>}</span><span>Cart</span></NavLink></nav>}

function FloatingSocialButtons(){
 return <aside className="floating-social-buttons" aria-label="Nila Collectionz social links">
  <a className="floating-social-button floating-facebook" href={STORE_FACEBOOK_URL} target="_blank" rel="noopener noreferrer" aria-label="Follow Nila Collectionz on Facebook">
   <FacebookIcon/>
   <span className="floating-social-tooltip" role="tooltip">Follow on Facebook</span>
  </a>
  <a className="floating-social-button floating-instagram" href={STORE_INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" aria-label="Follow Nila Collectionz on Instagram">
    <img src="/instagram-white.svg" alt="" aria-hidden="true" draggable="false"/>
   <span className="floating-social-tooltip" role="tooltip">Follow on Instagram</span>
  </a>
  <a className="floating-social-button floating-whatsapp" href={STORE_WHATSAPP_URL} target="_blank" rel="noopener noreferrer" aria-label="Chat with Nila Collectionz on WhatsApp">
    <img src="/whatsapp-logo.svg" alt="" aria-hidden="true" draggable="false"/>
   <span className="floating-social-tooltip" role="tooltip">Chat on WhatsApp</span>
  </a>
 </aside>
}

function Footer({support}:{support:PolicySupportSettings}){
 const phoneHref=support.supportPhone.replace(/[^\d+]/g,'')
 const whatsappDigits=support.whatsappNumber.replace(/\D/g,'')
 const addressLines=support.address.split(',').map(value=>value.trim()).filter(Boolean)
 return <footer className="site-footer">
  <div className="footer-branding">
   <img src="/nila-collectionz-brand.png" alt="Nila Collectionz"/>
   <p>The Grace of Cotton, The Beauty of Tradition.</p>
   <div className="footer-lotus-divider" aria-hidden="true"><span/><svg viewBox="0 0 36 24"><path d="M18 21C12 17 10 12 18 4c8 8 6 13 0 17Z"/><path d="M18 21C12 18 5 18 3 10c8-1 13 3 15 11ZM18 21c6-3 13-3 15-11-8-1-13 3-15 11Z"/><path d="M18 21V7"/></svg><span/></div>
  </div>
  <div className="footer-content">
   <section className="footer-section footer-brand-info">
    <h3>Nila Collectionz</h3>
    <p>Traditional sarees crafted with the finest cotton, quality and timeless elegance.</p>
    <div className="footer-socials">
     <a href={STORE_INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" aria-label="Instagram"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none"/></svg><span>Instagram</span></a>
     <a href={STORE_FACEBOOK_URL} target="_blank" rel="noopener noreferrer" aria-label="Facebook"><FacebookIcon/><span>Facebook</span></a>
     <a href="https://wa.me/?text=Hello%20Nila%20Collectionz%2C%20I%20would%20like%20product%20and%20order%20guidance." target="_blank" rel="noreferrer" aria-label="WhatsApp"><MessageCircle aria-hidden="true"/><span>WhatsApp</span></a>
    </div>
   </section>
   <section className="footer-section footer-explore">
    <h3>Quick Links</h3>
    <Link to="/collections">All Collections</Link>
    <Link to="/about">Our Story</Link>
   </section>
   <section className="footer-section footer-support">
    <h3>Customer Support</h3>
    <Link to="/contact">Contact Us</Link>
     {support.supportPhone&&<a href={`tel:${phoneHref}`}><Phone aria-hidden="true"/><span>{support.supportPhone}</span></a>}
     {support.contactEmail&&<a className="footer-support-email" href={`mailto:${support.contactEmail}`}><Mail aria-hidden="true"/><span>{support.contactEmail}</span></a>}
     {whatsappDigits&&<a href={`https://wa.me/${whatsappDigits}`} target="_blank" rel="noreferrer"><MessageCircle aria-hidden="true"/><span>WhatsApp Support</span></a>}
   </section>
   <section className="footer-section footer-policies">
    <h3>Customer Policies</h3>
    <Link to="/privacy-policy">Privacy Policy</Link>
    <Link to="/terms-and-conditions">Terms &amp; Conditions</Link>
    <Link to="/refund-and-cancellation-policy">Refund &amp; Cancellation Policy</Link>
    <Link to="/shipping-and-delivery-policy">Shipping &amp; Delivery Policy</Link>
   </section>
   <section className="footer-section footer-visit">
    <h3>Visit Us</h3>
    <div className="footer-address"><MapPin aria-hidden="true"/>{support.supportMapUrl?<a href={support.supportMapUrl} target="_blank" rel="noreferrer">{addressLines.map((line,index)=><span key={`${line}-${index}`}>{line}</span>)}</a>:<span>{support.address}</span>}</div>
   </section>
  </div>
  <div className="footer-information">
   <div><LockKeyhole aria-hidden="true"/><span>Secure Checkout</span></div>
   <div><CreditCard aria-hidden="true"/><span>Pay Online</span></div>
   <section className="footer-payments" aria-labelledby="footer-payments-heading">
    <h3 id="footer-payments-heading">Secure Payments</h3>
    <div className="footer-payment-badges">
     <span className="footer-payment-badge"><img src="/upi.svg" alt="UPI"/></span>
     <span className="footer-payment-badge"><img src="/visa.svg" alt="Visa"/></span>
     <span className="footer-payment-badge"><img src="/mastercard.svg" alt="Mastercard"/></span>
     <span className="footer-payment-badge"><img src="/rupay.svg" alt="RuPay"/></span>
    </div>
   </section>
  </div>
  <svg className="footer-cotton footer-cotton-left" viewBox="0 0 110 100" aria-hidden="true"><path d="M18 96C30 75 31 50 19 29M37 96c-2-27 9-48 28-65M72 96c-2-20 4-39 19-54"/><path d="M17 35c-10-6-12-16-5-23 9 2 13 9 10 18 6-11 15-12 22-5-2 10-10 14-21 13 11 4 14 12 7 20-9-3-13-10-11-18-3 10-11 13-19 8 1-9 7-13 17-13Z"/><path d="M64 36c-7-5-9-12-4-18 7 2 10 7 8 14 5-8 11-9 16-4-1 8-7 11-15 10 8 3 10 9 5 15-7-2-10-7-8-14-2 8-8 10-14 6 1-7 5-10 12-9Z"/></svg>
  <svg className="footer-cotton footer-cotton-right" viewBox="0 0 110 100" aria-hidden="true"><path d="M92 96C80 75 79 50 91 29M73 96c2-27-9-48-28-65M38 96c2-20-4-39-19-54"/><path d="M93 35c10-6 12-16 5-23-9 2-13 9-10 18-6-11-15-12-22-5 2 10 10 14 21 13-11 4-14 12-7 20 9-3 13-10 11-18 3 10 11 13 19 8-1-9-7-13-17-13Z"/><path d="M46 36c7-5 9-12 4-18-7 2-10 7-8 14-5-8-11-9-16-4 1 8 7 11 15 10-8 3-10 9-5 15 7-2 10-7 8-14 2 8 8 10 14 6-1-7-5-10-12-9Z"/></svg>
  <svg className="footer-fabric" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true"><path d="M0 85C210 20 410 120 650 74c215-42 390-60 790 4"/><path d="M0 102c245-70 442 36 680-18 225-51 452-61 760 14"/></svg>
  <div className="footer-copyright"><small>© {new Date().getFullYear()} Nila Collectionz</small></div>
 </footer>
}

function ProductCard({p,onAdd,priority=false}:{p:Product;onAdd:(p:Product,quantity?:number)=>void;priority?:boolean}){const image=[...(p.images||[])].sort((a,b)=>a.position-b.position)[0]
 return <article className="product-card"><Link to={`/products/${p.slug}`} className="product-image">{image?.url?<img src={image.url} alt={productImageAlt(p,image.alt)} loading={priority?'eager':'lazy'} fetchPriority={priority?'high':'auto'} decoding="async" width="600" height="800"/>:<div className="image-placeholder">Nila Collectionz</div>}</Link><div className="product-info"><h3><Link to={`/products/${p.slug}`}>{p.name}</Link></h3><p className="price">{formatINR(p.price)} {p.originalPrice&&p.originalPrice>p.price&&<del>{formatINR(p.originalPrice)}</del>}</p><button type="button" className="product-card-cart-button" disabled={!p.stockQuantity} onClick={()=>onAdd(p)}>{p.stockQuantity&&<ShoppingBag aria-hidden="true"/>}<span>{p.stockQuantity?'Add to Cart':'Sold Out'}</span></button></div></article>}

function EmptyState({title='A beautiful collection is coming soon',text='Our next edit is being prepared. Please visit again shortly.'}:{title?:string;text?:string}){return <div className="empty"><div>NC</div><h2>{title}</h2><p>{text}</p><Link className="button" to="/collections">Explore Collections</Link></div>}

function CollectionBannerSlider({slides,products}:{slides:BannerSlide[];products:Product[]}){
 const [active,setActive]=useState(0)
 const [dragX,setDragX]=useState(0)
 const startX=useRef<number|null>(null)
 useEffect(()=>{const timer=window.setInterval(()=>setActive(index=>(index+1)%slides.length),5500);return()=>window.clearInterval(timer)},[slides.length])
 const goTo=(index:number)=>setActive((index+slides.length)%slides.length)
 const startDrag=(event:React.PointerEvent<HTMLDivElement>)=>{if(event.target instanceof Element&&event.target.closest('a,button'))return;startX.current=event.clientX;event.currentTarget.setPointerCapture(event.pointerId)}
 const moveDrag=(event:React.PointerEvent<HTMLDivElement>)=>{if(startX.current===null)return;setDragX(event.clientX-startX.current)}
 const endDrag=(event:React.PointerEvent<HTMLDivElement>)=>{if(startX.current===null)return;const distance=event.clientX-startX.current;if(Math.abs(distance)>55)goTo(active+(distance<0?1:-1));startX.current=null;setDragX(0)}
 return <section className="collection-banner" aria-label="Featured collections" data-reveal onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={()=>{startX.current=null;setDragX(0)}}>
  <div className="collection-banner-track" style={{transform:`translate3d(calc(${-active*100}% + ${dragX}px),0,0)`}}>
   {slides.map((slide,index)=>{
    const linkedProduct=slide.productId?products.find(product=>product._id===slide.productId&&product.isActive):undefined
    const destination=slide.productId?(linkedProduct?`/products/${encodeURIComponent(linkedProduct.slug)}`:'/collections'):slide.link
    return <article className="collection-banner-slide" key={`${slide.title}-${index}`} aria-hidden={index!==active}>
     <img src={slide.image} alt={slide.title} draggable="false"/>
     <div className="collection-banner-shade"/>
     <div className="collection-banner-copy">
      <h2>{slide.title}</h2>
      <Link className="collection-banner-button" to={destination}>{slide.buttonText}</Link>
      <div className="collection-banner-dots" aria-label="Choose banner">
       {slides.map((dot,dotIndex)=><button key={dot.title} type="button" className={dotIndex===active?'active':''} aria-label={`Show banner ${dotIndex+1}`} onClick={()=>goTo(dotIndex)}><span/></button>)}
      </div>
     </div>
    </article>
   })}
  </div>
 </section>
}

const getProductCategory=(product:Product):string|null=>{
 if(product.category&&COLLECTION_CATEGORIES.some(item=>item.id===product.category))return product.category
 const text=`${product.name} ${product.slug} ${product.fabricDetails||''}`.toLowerCase()
 if(/\b(kachi|kacchi)\b/.test(text))return 'kachi-cotton'
 if(/\b(mul|mull)\b/.test(text))return 'mul-cotton'
 if(/\b(sungadi|sungudi)\b/.test(text))return 'sungadi-cotton'
 if(/\b(khadi|khaddar)\b/.test(text))return 'khadi-cotton'
 if(/\btissue\b/.test(text))return 'tissue'
 return null
}

function DiscoverSection({products,categoryImages}:{products:Product[];categoryImages:CategoryImage[]}){
  const categories=categoryImages.map(savedCategory=>{
   const known=COLLECTION_CATEGORIES.find(item=>item.id===savedCategory.id)
   const category={id:savedCategory.id,title:savedCategory.title||known?.title||savedCategory.id}
   const product=products.find(item=>item.isActive&&getProductCategory(item)===category.id&&item.images?.some(image=>image.url))
   return {...category,image:savedCategory.image||product?.images.find(image=>image.url)?.url}
  })
 return <section className="discover" data-reveal>
  <p className="discover-kicker"><span/>EXPLORE NILA<span/></p>
  <h2>Discover Nila Collectionz</h2>
  <p className="discover-lead">Timeless textiles, thoughtful craftsmanship and contemporary Indian style.</p>
  <div className="discover-grid">
   {categories.map(category=><Link className="discover-card" key={category.id} to={`/collections?category=${category.id}`} aria-label={`Browse ${category.title.toLowerCase()}`}>
    {category.image?<img src={category.image} alt={`${category.title.toLowerCase()} collection`} loading="lazy"/>:<span className={`discover-placeholder discover-placeholder-${category.id}`} role="img" aria-label={`Temporary ${category.title.toLowerCase()} image placeholder`}/>}
    <span className="discover-card-title">{category.title}</span>
   </Link>)}
  </div>
 </section>
}

function Home({products,onAdd,categoryImages}:{products:Product[];onAdd:(p:Product,quantity?:number)=>void;categoryImages:CategoryImage[]}){const arrivals=[...products].sort((a,b)=>+new Date(b.createdAt)-+new Date(a.createdAt)).slice(0,6)
 return <main><section className="hero"><div className="hero-image"> <img src="/front-main-image.png" alt="Traditional cotton sarees in an elegant festive setting" fetchPriority="high" decoding="async"/><div className="hero-shade"/></div><div className="hero-inner"><div className="hero-copy"><p className="hero-kicker">Celebration of cotton</p><h1>Where Tradition<br/><em>Meets Elegance.</em></h1><p>Discover thoughtfully selected cotton sarees that bring together timeless tradition and everyday comfort.</p><div><Link className="button" to="/collections">Explore Collections</Link></div></div></div></section><DiscoverSection products={products} categoryImages={categoryImages}/><div className="home-arrivals" data-reveal><Section title="New Arrivals">{arrivals.length?<div className="product-grid home-arrivals-grid">{arrivals.map(p=><ProductCard key={p._id} p={p} onAdd={onAdd}/>)}<Link className="home-arrivals-see-all" to="/collections" aria-label="See all collections"><ShoppingBag aria-hidden="true"/><span className="home-arrivals-see-all-title">Explore More</span><span className="home-arrivals-see-all-button">See All Collections <ArrowRight aria-hidden="true"/></span></Link></div>:<EmptyState title="Fresh arrivals are on the way"/>}</Section></div><section className="why" data-reveal><h2>Why choose Nila</h2><div><article><b>01</b><h3>Authentic Cotton</h3><p>Comfortable, breathable sarees chosen with care.</p></article><article><b>02</b><h3>Curated Designs</h3><p>Traditional charm, refined for the modern wardrobe.</p></article><article><b>03</b><h3>Secure Shopping</h3><p>Protected checkout with secure online payment options.</p></article></div></section></main>}

function Section({title,link,children}:{title:string;link?:string;children:ReactNode}){return <section className="section"><div className="section-head"><h2>{title}</h2>{link&&<Link to={link}>View all →</Link>}</div>{children}</section>}

function Collections({products,onAdd,slides,categoryImages}:{products:Product[];onAdd:(p:Product,quantity?:number)=>void;slides:BannerSlide[];categoryImages:CategoryImage[]}){
 const [sort,setSort]=useState('new')
 const [mobileFilter,setMobileFilter]=useState<'sort'|'category'|null>(null)
 const [searchParams,setSearchParams]=useSearchParams()
 const search=searchParams.get('search')||''
 const requestedCategory=searchParams.get('category')?.toLowerCase()
 const [selectedCategory,setSelectedCategory]=useState(requestedCategory||'all')
 const categoryOptions=useMemo(()=>{
  const options=categoryImages.map(item=>({id:item.id,title:item.title||COLLECTION_CATEGORIES.find(fixed=>fixed.id===item.id)?.title||item.id}))
  const seen=new Set(options.map(option=>option.id))
  products.forEach(product=>{
   if(!product.category||seen.has(product.category))return
   seen.add(product.category)
   options.push({id:product.category,title:product.category.replace(/[-_]+/g,' ').replace(/\b\w/g,char=>char.toUpperCase())})
  })
  return options
 },[categoryImages,products])
 const selectedCategoryData=selectedCategory==='all'?null:categoryOptions.find(item=>item.id===selectedCategory)
 const categoryTitle=selectedCategoryData?.title||'All Collections'
 const sortOptions=[{value:'new',label:'Newest'},{value:'low',label:'Price: Low to High'},{value:'high',label:'Price: High to Low'}]
 const sortLabel=sort==='new'?'Newest':sort==='low'?'Low to High':'High to Low'
 const categoryLabel=selectedCategory==='all'?'All Categories':selectedCategoryData?.title||selectedCategory
 useEffect(()=>{
  const nextCategory=requestedCategory||'all'
  Promise.resolve().then(()=>setSelectedCategory(nextCategory))
 },[requestedCategory])
 useEffect(()=>{
  if(!mobileFilter)return
  const previousOverflow=document.body.style.overflow
  const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape')setMobileFilter(null)}
  document.body.style.overflow='hidden'
  window.addEventListener('keydown',closeOnEscape)
  return()=>{document.body.style.overflow=previousOverflow;window.removeEventListener('keydown',closeOnEscape)}
 },[mobileFilter])
 const visible=useMemo(()=>{let x=products.filter(p=>{
  if(!p.isActive)return false
  if(selectedCategory!=='all'){
   const fixedCategory=COLLECTION_CATEGORIES.some(item=>item.id===selectedCategory)
   if(fixedCategory){if(getProductCategory(p)!==selectedCategory)return false}
   else{
    if(p.category!==selectedCategory){
     const haystack=`${p.name} ${p.sku} ${p.description} ${p.fabricDetails||''}`.toLowerCase()
     if(!haystack.includes((selectedCategoryData?.title||selectedCategory).toLowerCase()))return false
    }
   }
  }
  if(!productMatchesSearch(p,search))return false
  return true
  });if(sort==='low')x=[...x].sort((a,b)=>a.price-b.price);if(sort==='high')x=[...x].sort((a,b)=>b.price-a.price);if(sort==='new')x=[...x].sort((a,b)=>+new Date(b.createdAt)-+new Date(a.createdAt));return x},[products,search,sort,selectedCategory,selectedCategoryData])
 return <>
  <CollectionBannerSlider slides={slides} products={products}/>
  <main className="page collections-page">
   <div className="page-title"><p className="eyebrow">Threads of Tradition</p><h1>{categoryTitle}</h1></div>
   <div className="toolbar">
    <div className="toolbar-search"><Search aria-hidden="true"/><input aria-label="Search sarees" value={search} onChange={event=>{const normalized=normalizeProductSearchQuery(event.target.value);setSearchParams(current=>{const next=new URLSearchParams(current);if(normalized)next.set('search',normalized);else next.delete('search');return next},{replace:true})}} placeholder="Search sarees..."/></div>
    <button type="button" className="collection-filter-control" aria-haspopup="dialog" aria-expanded={mobileFilter==='sort'} onClick={()=>setMobileFilter('sort')}><ArrowDownUp aria-hidden="true"/><span>{sortLabel}</span><ChevronDown aria-hidden="true"/></button>
    <button type="button" className="collection-filter-control" aria-haspopup="dialog" aria-expanded={mobileFilter==='category'} onClick={()=>setMobileFilter('category')}><LayoutGrid aria-hidden="true"/><span>{categoryLabel}</span><ChevronDown aria-hidden="true"/></button>
   </div>
   {visible.length?<div className="product-grid">{visible.map((p,index)=><ProductCard key={p._id} p={p} onAdd={onAdd} priority={index<2}/>)}</div>:<EmptyState title={selectedCategoryData?`No ${categoryTitle.toLowerCase()} available yet`:'No sarees match your selection'} text="Try changing the search or filters."/>}
  </main>
  {mobileFilter&&<div className="collection-filter-backdrop" onClick={()=>setMobileFilter(null)}>
   <section className="collection-filter-dialog" role="dialog" aria-modal="true" aria-labelledby="collection-filter-title" onClick={event=>event.stopPropagation()}>
    <div className="collection-filter-dialog-heading"><div><p>FILTER BY</p><h2 id="collection-filter-title">{mobileFilter==='sort'?'Sort by':'Category'}</h2></div><button type="button" aria-label="Close filter options" onClick={()=>setMobileFilter(null)}><X aria-hidden="true"/></button></div>
    <div className="collection-filter-options">
     {(mobileFilter==='sort'?sortOptions:[{value:'all',label:'All Categories'},...categoryOptions.map(option=>({value:option.id,label:option.title}))]).map(option=>{
      const selected=mobileFilter==='sort'?sort===option.value:selectedCategory===option.value
      return <button type="button" key={option.value} aria-pressed={selected} className={selected?'selected':''} onClick={()=>{if(mobileFilter==='sort')setSort(option.value);else{setSelectedCategory(option.value);setSearchParams(current=>{const next=new URLSearchParams(current);if(option.value==='all')next.delete('category');else next.set('category',option.value);return next},{replace:true})}setMobileFilter(null)}}><span>{option.label}</span>{selected&&<Check aria-hidden="true"/>}</button>
     })}
    </div>
   </section>
  </div>}
 </>
}

function ProductPage({products,onAdd,loading}:{products:Product[];onAdd:(p:Product,quantity?:number)=>void;loading:boolean}){
 const {slug}=useParams()
 const p=products.find(x=>x.slug===slug)
 const [qty,setQty]=useState(1)
 const [main,setMain]=useState(0)
 const [fullscreen,setFullscreen]=useState(false)
 const [notifyOpen,setNotifyOpen]=useState(false)
 const [notifyEmail,setNotifyEmail]=useState('')
 const [notifyStatus,setNotifyStatus]=useState('')
 const [notifyBusy,setNotifyBusy]=useState(false)
 const touchStart=useRef<number|null>(null)
 if(!p&&loading)return <main className="product-page" aria-busy="true"><div className="product-detail"><p>Loading saree details…</p></div></main>
 if(!p)return <main className="page"><EmptyState title="Saree not found" text="This product may be unavailable or unpublished."/></main>
 const images=[...p.images].sort((a,b)=>a.position-b.position)
 const related=products.filter(x=>x._id!==p._id&&x.isActive).slice(0,4)
 const whatsapp=`https://wa.me/?text=${encodeURIComponent(`Hello Nila Collectionz, I am interested in ${p.name} (SKU: ${p.sku}), price ${formatINR(p.price)}. ${window.location.href}`)}`
 const available=p.stockQuantity>0
 const categoryId=getProductCategory(p)
 const category=COLLECTION_CATEGORIES.find(item=>item.id===categoryId)?.title
 const discount=p.originalPrice&&p.originalPrice>p.price?Math.round(((p.originalPrice-p.price)/p.originalPrice)*100):0
 const submitNotify=async(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault()
  setNotifyBusy(true)
  setNotifyStatus('')
  const email=notifyEmail.trim()
  if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)){setNotifyStatus('Please enter a valid email address.');setNotifyBusy(false);return}
  try{
   const response=await fetch('/api/notifications/subscribe',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({productId:p._id,email})})
   const data=await response.json()
   if(!response.ok){setNotifyStatus(data.error||'Unable to save your notification request.');return}
   setNotifyStatus(data.emailConfigured===false?'Your notification is registered. Email delivery is not configured yet.':'You will be notified when this saree is back in stock.')
  }catch{setNotifyStatus('Unable to save your notification request.')}
  finally{setNotifyBusy(false)}
 }
 return <main className="product-page">
  <nav className="product-breadcrumb" aria-label="Breadcrumb"><Link to="/">Home</Link><ChevronRight aria-hidden="true"/><Link to="/collections">Collections</Link>{category&&categoryId&&<><ChevronRight aria-hidden="true"/><Link to={`/collections?category=${encodeURIComponent(categoryId)}`}>{category}</Link></>}<ChevronRight aria-hidden="true"/><span aria-current="page">{p.name}</span></nav>
  <div className="gallery">
   <div className="main-image" onTouchStart={event=>{touchStart.current=event.touches[0]?.clientX??null}} onTouchEnd={event=>{if(touchStart.current===null||images.length<2)return;const end=event.changedTouches[0]?.clientX??touchStart.current;const difference=touchStart.current-end;if(Math.abs(difference)>45)setMain(value=>difference>0?Math.min(images.length-1,value+1):Math.max(0,value-1));touchStart.current=null}}>
    {images[main]?<img src={images[main].url} alt={productImageAlt(p,images[main].alt)} loading="eager" fetchPriority="high" decoding="async" width="1200" height="1500"/>:<div className="image-placeholder">Nila Collectionz</div>}
    {images[main]&&<button type="button" className="gallery-expand" aria-label="View image fullscreen" onClick={()=>setFullscreen(true)}><Maximize2 aria-hidden="true"/></button>}
   </div>
   {images.length>1&&<div className="thumbs" aria-label="Product images">{images.map((img,i)=><button key={i} type="button" onClick={()=>setMain(i)} className={main===i?'active':''} aria-label={`Show product image ${i+1}`} aria-pressed={main===i}><img src={img.url} alt={productImageAlt(p,img.alt)} loading="lazy" decoding="async" width="100" height="125"/></button>)}</div>}
  </div>
  <div className="product-detail">
   {category&&<p className="product-eyebrow">{category}</p>}
   <h1>{p.name}</h1>
   <p className="sku">SKU: {p.sku}</p>
   <p className="detail-price"><strong>{formatINR(p.price)}</strong>{p.originalPrice&&p.originalPrice>p.price&&<del>{formatINR(p.originalPrice)}</del>}{discount>0&&<span className="discount-badge">{discount}% OFF</span>}</p>
   <p className={available?'stock-text':'stock-text unavailable'}><span/> {available?'Available':'Out of Stock'}</p>
   {p.description&&<ProductDescription description={p.description}/>}
   <div className="product-specifications">{p.fabricDetails&&<dl><dt>Fabric</dt><dd>{p.fabricDetails}</dd></dl>}{p.color&&<dl><dt>Colour</dt><dd>{p.color}</dd></dl>}{p.careInstructions&&<dl><dt>Care</dt><dd>{p.careInstructions}</dd></dl>}</div>
   {available?<>
    <div className="buy-row"><div className="qty" aria-label="Quantity"><button type="button" aria-label="Decrease quantity" disabled={qty<=1} onClick={()=>setQty(value=>Math.max(1,value-1))}><Minus aria-hidden="true"/></button><span aria-live="polite">{qty}</span><button type="button" aria-label="Increase quantity" disabled={qty>=99} onClick={()=>setQty(value=>Math.min(99,value+1))}><Plus aria-hidden="true"/></button></div><button className="button product-add-button" onClick={()=>onAdd(p,qty)}><ShoppingBag aria-hidden="true"/> Add to Cart</button></div>
    <div className="secondary-actions"><Link className="button outline" to="/cart">Buy Now</Link><a className="whatsapp" href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle size={17}/> Order via WhatsApp</a></div>
   </>:<button type="button" className="notify-me-button" onClick={()=>{setNotifyStatus('');setNotifyOpen(true)}}><Bell aria-hidden="true"/> Notify Me</button>}
  </div>
  {fullscreen&&images[main]&&<div className="product-fullscreen-backdrop" role="dialog" aria-modal="true" aria-label="Fullscreen product image" onClick={()=>setFullscreen(false)}><button type="button" className="product-fullscreen-close" aria-label="Close fullscreen image" onClick={()=>setFullscreen(false)}><X aria-hidden="true"/></button><img src={images[main].url} alt={productImageAlt(p,images[main].alt)} onClick={event=>event.stopPropagation()} onDoubleClick={event=>event.currentTarget.classList.toggle('zoomed')}/></div>}
  {notifyOpen&&<div className="notify-modal-backdrop" role="presentation" onClick={()=>setNotifyOpen(false)}><form className="notify-modal" role="dialog" aria-modal="true" aria-labelledby="notify-modal-title" onSubmit={submitNotify} onClick={event=>event.stopPropagation()}>
   <button type="button" className="notify-modal-close" aria-label="Close notification form" onClick={()=>setNotifyOpen(false)}><X aria-hidden="true"/></button>
   <div className="notify-modal-product">{images[0]?.url&&<img src={images[0].url} alt={p.name}/>}<div><p>Back-in-stock notification</p><h2 id="notify-modal-title">{p.name}</h2></div></div>
   <p className="notify-modal-message">Get notified when this saree is back in stock.</p>
   <label htmlFor="notify-email">Email address</label>
   <input id="notify-email" type="email" required value={notifyEmail} onChange={event=>setNotifyEmail(event.target.value)} placeholder="you@example.com"/>
   {notifyStatus&&<p className="notify-modal-status" role="status">{notifyStatus}</p>}
   <button type="submit" className="notify-modal-submit" disabled={notifyBusy}><Bell aria-hidden="true"/>{notifyBusy?'Saving…':'Notify Me'}</button>
  </form></div>}
  {related.length>0&&<Section title="You may also like">{<div className="product-grid">{related.map(x=><ProductCard key={x._id} p={x} onAdd={onAdd}/>)}</div>}</Section>}
 </main>
}

function Cart({cart,setCart,onCheckout}:{cart:CartItem[];setCart:(x:CartItem[])=>void;onCheckout:()=>void}){
 const itemCount=cart.reduce((count,item)=>count+item.quantity,0)
 const originalProductTotal=cart.reduce((amount,item)=>amount+Math.max(item.product.price,item.product.originalPrice||item.product.price)*item.quantity,0)
 const discount=cart.reduce((amount,item)=>amount+Math.max(0,(item.product.originalPrice||item.product.price)-item.product.price)*item.quantity,0)
 const payableSubtotal=originalProductTotal-discount
 const shipping=0
 const total=payableSubtotal+shipping
 const change=(id:string,quantity:number)=>setCart(cart.map(item=>item.product._id===id?{...item,quantity:Math.max(1,Math.min(quantity,99))}:item).filter(item=>item.quantity>0))
 const whatsapp=`https://wa.me/?text=${encodeURIComponent(`Hello Nila Collectionz, I would like to order:\n${cart.map(item=>`${item.product.name} (${item.product.sku}) × ${item.quantity} — ${formatINR(item.product.price*item.quantity)}`).join('\n')}\nOriginal Product Total: ${formatINR(originalProductTotal)}\nDiscount: ${formatINR(discount)}\nSubtotal After Discount: ${formatINR(payableSubtotal)}\nShipping Charges: Calculated at checkout\nGrand Total: ${formatINR(total)} plus configured shipping\nPlease share availability and order details.`)}`
 return <main className={`page cart-page${cart.length?' cart-page-has-items':''}`}>
  <div className="cart-page-heading">
   <div className="cart-title-row"><h1>Shopping Cart</h1><p><span className="cart-numeric">{itemCount}</span> {itemCount===1?'item':'items'} in your bag</p></div>
  </div>
  {cart.length?<div className="cart-layout">
   <section className="cart-list" aria-label="Shopping cart items">
    <div className="cart-items">{cart.map(item=>{
     const product=item.product
     const image=product.images?.find(entry=>entry.url)?.url
     const lineTotal=product.price*item.quantity
     return <article className="cart-item" key={product._id}>
      <Link className="cart-product-image" to={`/products/${product.slug}`}>{image?<img src={image} alt={product.name}/>:<span aria-label="Product image unavailable">NC</span>}</Link>
      <div className="cart-item-details">
       <div className="cart-item-title-row"><div><p className="cart-item-eyebrow">{product.fabricDetails||'Cotton Saree'}</p><h3><Link to={`/products/${product.slug}`}>{product.name}</Link></h3></div><button className="cart-remove" type="button" aria-label={`Remove ${product.name} from cart`} onClick={()=>setCart(cart.filter(entry=>entry.product._id!==product._id))}><Trash2/></button></div>
       <div className="cart-product-meta">{product.color&&<span>Colour: {product.color}</span>}<span className={product.stockQuantity>0?'cart-availability':'cart-availability unavailable'}>{product.stockQuantity>0?'Available':'Out of Stock'}</span></div>
       <div className="cart-item-bottom">
        <div className="cart-item-actions">
         <div className="cart-quantity" aria-label={`Quantity: ${item.quantity}`}>
          <button type="button" aria-label={`Decrease ${product.name} quantity`} disabled={item.quantity<=1} onClick={()=>change(product._id,item.quantity-1)}>−</button>
          <span><span className="cart-numeric">{item.quantity}</span></span>
          <button type="button" aria-label={`Increase ${product.name} quantity`} disabled={item.quantity>=99} onClick={()=>change(product._id,item.quantity+1)}>+</button>
         </div>
        </div>
        <div className="cart-line-price"><span>Item total</span><strong><span className="cart-numeric">{formatINR(lineTotal)}</span></strong></div>
       </div>
       <p className="cart-unit-price"><span className="cart-numeric">{formatINR(product.price)}</span>{product.originalPrice&&product.originalPrice>product.price&&<del><span className="cart-numeric">{formatINR(product.originalPrice)}</span></del>} <span>per item</span></p>
      </div>
     </article>
    })}</div>
   </section>
   <aside className="summary cart-summary">
    <h2>Order Summary</h2>
    <p className="cart-summary-row"><span>Original Product Total</span><strong><span className="cart-numeric">{formatINR(originalProductTotal)}</span></strong></p>
    <p className="cart-summary-row"><span>Discounts</span><strong className="cart-discount"><span className="cart-numeric">−{formatINR(discount)}</span></strong></p>
    <p className="cart-summary-row"><span>Subtotal After Discount</span><strong><span className="cart-numeric">{formatINR(payableSubtotal)}</span></strong></p>
    <p className="cart-summary-row"><span>Shipping Charges</span><strong>Calculated after PIN code</strong></p>
    <p className="cart-summary-total"><span>Subtotal before shipping</span><strong><span className="cart-numeric">{formatINR(total)}</span></strong></p>
    <button className="cart-proceed" type="button" onClick={onCheckout}><LockKeyhole/><span>Proceed to Checkout</span><ArrowRight/></button>
    <a className="cart-whatsapp" href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle/> Order via WhatsApp</a>
    <p className="cart-secure-note"><LockKeyhole/> Secure checkout</p>
   </aside>
  </div>:<section className="cart-empty">
   <div className="cart-empty-icon"><ShoppingCart/></div>
   <p className="cart-summary-eyebrow">YOUR SELECTION</p>
   <h2>Your cart is waiting</h2>
   <p>Discover thoughtfully chosen cotton sarees and find a piece to treasure.</p>
   <Link className="cart-proceed cart-empty-button" to="/collections">Explore Collections</Link>
  </section>}
 </main>
}

function OrderConfirmation({support}:{support:PolicySupportSettings}){const {orderId}=useParams();const [displayNumber,setDisplayNumber]=useState('');const [status,setStatus]=useState<'loading'|'confirmed'|'unauthorized'|'error'>(()=>{if(!orderId)return 'error';return sessionStorage.getItem(`nila-order-access:${orderId}`)?'loading':'unauthorized'});useEffect(()=>{if(!orderId)return;const fragmentAccess=new URLSearchParams(window.location.hash.replace(/^#/,'')).get('access')||'';if(fragmentAccess)sessionStorage.setItem(`nila-order-access:${orderId}`,fragmentAccess);const accessToken=sessionStorage.getItem(`nila-order-access:${orderId}`)||'';if(!accessToken)return;fetch(`/api/orders/${encodeURIComponent(orderId)}`,{headers:{'x-order-access-token':accessToken}}).then(async response=>{const data=await response.json().catch(()=>({}));if(response.status===401||response.status===403){setStatus('unauthorized');return}if(!response.ok){setStatus('error');return}setDisplayNumber(getOrderDisplayNumber(data)||orderId);setStatus(data?.orderStatus==='Cancelled'?'error':'confirmed')}).catch(()=>setStatus('error'))},[orderId]);const whatsappDigits=support.whatsappNumber.replace(/\D/g,'');return <SimplePage title={status==='confirmed'?'Order confirmed':status==='unauthorized'?'Order access required':status==='error'?'Unable to confirm order':'Confirming your order'}><p>{status==='loading'?'Please wait while we confirm your order.':status==='confirmed'?`Thank you. Your order ${displayNumber||orderId} has been received.`:status==='unauthorized'?'This order link requires the secure access from the original checkout.':'We could not confirm this order right now. Please contact support.'}</p>{status==='confirmed'&&<section className="order-unboxing-reminder"><h2>Please Remember</h2><p>Record a continuous unboxing video before opening your parcel. If you receive a damaged or incorrect product, contact our customer support team with your order ID and available evidence. A missing video alone does not remove applicable consumer rights.</p><div><Link to="/refund-and-cancellation-policy">View Refund &amp; Cancellation Policy</Link><Link to="/contact">Contact Customer Support</Link></div><div>{support.supportPhone&&<a href={`tel:${support.supportPhone.replace(/[^\d+]/g,'')}`}>{support.supportPhone}</a>}{support.contactEmail&&<a href={`mailto:${support.contactEmail}`}>{support.contactEmail}</a>}{whatsappDigits&&<a href={`https://wa.me/${whatsappDigits}`} target="_blank" rel="noopener noreferrer">WhatsApp Support</a>}</div></section>}</SimplePage>}

type DeliveryMethod='ST Courier'|'India Post'
type ShippingQuote={pinCode:string;state:string;deliveryPartner:DeliveryMethod;totalSarees:number;totalWeightGrams:number;billedWeightKg:number;ratePerKgPaise:number;shippingChargePaise:number;totalPaise:number;quoteVersion:string}
type ShippingQuoteOption={quote?:ShippingQuote;error?:string}
type ShippingQuoteOptions=Partial<Record<DeliveryMethod,ShippingQuoteOption>>
const DELIVERY_METHODS:DeliveryMethod[]=['ST Courier','India Post']
const formatShippingINR=(paise:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:paise%100===0?0:2,maximumFractionDigits:2}).format(paise/100)
const checkoutAddressIsValid=(form:HTMLFormElement|null,state:string)=>{
 if(!form||!isIndianState(state))return false
 const phone=form.querySelector<HTMLInputElement>('input[name="phone"]')
 if(!phone||!normalizeIndianMobile(phone.value))return false
 return Array.from(form.querySelectorAll<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>('input:not([name="deliveryMethod"]):not([name="policyAccepted"]):not([name="phone"]),select,textarea')).every(control=>control.checkValidity())
}
function Checkout({cart,support}:{cart:CartItem[];support:PolicySupportSettings}){
 const {notify}=useAdminToasts()
 const [status,setStatus]=useState('')
 const [submitting,setSubmitting]=useState(false)
 const [shippingPin,setShippingPin]=useState('')
 const [shippingState,setShippingState]=useState('')
 const [selectedDelivery,setSelectedDelivery]=useState<DeliveryMethod|null>(null)
 const [quoteState,setQuoteState]=useState<{key:string;options:ShippingQuoteOptions}|null>(null)
 const [confirmationKey,setConfirmationKey]=useState('')
 const [addressValid,setAddressValid]=useState(false)
 const [policyAccepted,setPolicyAccepted]=useState(false)
 const [policyError,setPolicyError]=useState('')
 const formRef=useRef<HTMLFormElement|null>(null)
 const navigate=useNavigate()
 const submitInProgress=useRef(false)
 const cartQuoteItems=useMemo(()=>cart.map(item=>({productId:item.product._id,quantity:item.quantity})),[cart])
 const cartQuoteKey=cartQuoteItems.map(item=>`${item.productId}:${item.quantity}`).join(',')
 const quoteKey=isIndianState(shippingState)&&/^[1-9]\d{5}$/.test(shippingPin)&&cartQuoteItems.length?`${shippingState}|${shippingPin}|${cartQuoteKey}`:''
 const quoteOptions=quoteState?.key===quoteKey?quoteState.options:null
 const deliveryQuotePending=Boolean(quoteKey&&!quoteOptions)
 const availableDeliveryMethods=useMemo<DeliveryMethod[]>(()=>{
  if(!isIndianState(shippingState))return[]
  return isStCourierAvailableInState(shippingState)?DELIVERY_METHODS:['India Post']
 },[shippingState])
 const deliveryMethod=selectedDelivery
 const currentQuote=deliveryMethod?quoteOptions?.[deliveryMethod]?.quote:undefined
 const selectionKey=deliveryMethod&&quoteKey?`${quoteKey}|${deliveryMethod}`:''
 useEffect(()=>{
  if(!quoteKey)return
  const controller=new AbortController()
  const timer=window.setTimeout(()=>{
   void Promise.all(availableDeliveryMethods.map(async partner=>{
    try{
     const response=await fetch('/api/shipping/quote',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({pinCode:shippingPin,state:shippingState,deliveryPartner:partner,items:cartQuoteItems}),signal:controller.signal})
     const data=await response.json().catch(()=>({}))
     if(!response.ok){
      const message=typeof data.error==='string'?data.error:'Unable to calculate shipping.'
      return[partner,{error:message}] as const
     }
     const expectedSarees=cartQuoteItems.reduce((sum,item)=>sum+item.quantity,0)
     const expectedBillableKg=Number.isSafeInteger(data.totalWeightGrams)&&data.totalWeightGrams>0?Math.ceil(data.totalWeightGrams/1000):0
     if(data.pinCode!==shippingPin||data.state!==shippingState||data.deliveryPartner!==partner||data.totalSarees!==expectedSarees||!expectedBillableKg||data.billedWeightKg!==expectedBillableKg||!Number.isSafeInteger(data.ratePerKgPaise)||data.ratePerKgPaise<0||!Number.isSafeInteger(data.shippingChargePaise)||data.shippingChargePaise!==expectedBillableKg*data.ratePerKgPaise||typeof data.quoteVersion!=='string'||!Number.isSafeInteger(data.totalPaise))throw new Error('The shipping quote response is invalid.')
     return[partner,{quote:data as ShippingQuote}] as const
    }catch(reason){
     return[partner,{error:reason instanceof Error?reason.message:'Unable to calculate shipping.'}] as const
    }
   })).then(results=>{
    if(controller.signal.aborted)return
    const options:ShippingQuoteOptions={}
    results.forEach(([partner,option])=>{options[partner]=option})
    setQuoteState({key:quoteKey,options})
    availableDeliveryMethods.map(partner=>options[partner]).filter((option):option is ShippingQuoteOption=>Boolean(option?.error)).forEach(option=>notify('error',option.error||'Unable to calculate shipping.','Shipping quote failed'))
   })
  },200)
  return()=>{window.clearTimeout(timer);controller.abort()}
 },[quoteKey,shippingPin,shippingState,cartQuoteItems,availableDeliveryMethods,notify])

 const submit=async(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault()
  if(submitInProgress.current)return
  if(!policyAccepted){setPolicyError('Please review and accept all four website policies before payment.');return}
  const form=event.currentTarget
  const validAddress=checkoutAddressIsValid(form,shippingState)
  setAddressValid(validAddress)
  if(!validAddress){notify('warning','Complete the required address fields and select a delivery method.','Checkout details required');return}
  if(!currentQuote||!deliveryMethod){notify('warning','Choose a delivery method and wait for its shipping quote.','Shipping quote required');return}
  submitInProgress.current=true
  setSubmitting(true)
  setStatus('')
  if(confirmationKey===selectionKey)setConfirmationKey('')
  let orderId=''
  let confirmationOrderNumber=''
  let reservationToken=''
  let accessToken=''
  let releaseStockReservation=true
  try{
   const formData=new FormData(form)
   const customer={name:String(formData.get('name')),phone:String(formData.get('phone')),email:String(formData.get('email')||''),address:String(formData.get('address')),landmark:String(formData.get('landmark')||''),city:String(formData.get('city')),state:String(formData.get('state')),pin:String(formData.get('pin'))}
   const policyVersions=Object.fromEntries(POLICY_IDS.map(id=>[id,POLICY_VERSION]))
   const orderResponse=await fetch('/api/orders',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({customer,paymentMethod:'ONLINE',deliveryPartner:deliveryMethod,items:cartQuoteItems,expectedTotalPaise:currentQuote.totalPaise,expectedQuoteVersion:currentQuote.quoteVersion,policyAcceptance:{accepted:true,versions:policyVersions}})})
   const order=await orderResponse.json().catch(()=>({}))
   if(!orderResponse.ok){
    if(orderResponse.status===409&&String(order.error||'').toLowerCase().includes('policy')){
    setPolicyAccepted(false)
    setPolicyError('The website policies changed. Refresh checkout, review them, and accept again.')
     return
    }
    if(orderResponse.status===409&&order.requiresConfirmation&&order.quote){
     const updatedQuote=order.quote as ShippingQuote
     if(updatedQuote.deliveryPartner!==deliveryMethod)throw new Error('The shipping quote no longer matches the selected delivery method.')
     setQuoteState(current=>current?.key===quoteKey?{...current,options:{...current.options,[deliveryMethod]:{quote:updatedQuote}}}:current)
     setConfirmationKey(selectionKey)
     notify('warning',order.error||'The total changed. Review the updated amount and confirm again.','Order total updated')
     return
    }
    throw new Error(order.error||'Unable to place order')
   }
   orderId=typeof order.orderId==='string'?order.orderId:''
   confirmationOrderNumber=typeof order.displayOrderNumber==='string'&&order.displayOrderNumber?order.displayOrderNumber:orderId
   reservationToken=typeof order.reservationToken==='string'?order.reservationToken:''
   accessToken=typeof order.accessToken==='string'?order.accessToken:''
   if(!orderId||!reservationToken||!accessToken)throw new Error('The order reservation could not be confirmed. Please try again.')
   sessionStorage.setItem(`nila-order-access:${confirmationOrderNumber}`,accessToken)
   const paymentResponse=await fetch('/api/payments/create-order',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({orderId,accessToken})})
   const payment=await paymentResponse.json().catch(()=>({}))
   if(!paymentResponse.ok||!payment.razorpayOrderId)throw new Error(payment.error||'Unable to start payment')
   const script=await new Promise<boolean>(resolve=>{
    if(document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]'))return resolve(true)
    const element=document.createElement('script')
    element.src='https://checkout.razorpay.com/v1/checkout.js'
    element.onload=()=>resolve(true)
    element.onerror=()=>resolve(false)
    document.body.appendChild(element)
   })
   if(!script)throw new Error('Unable to load Razorpay')
   let finishPaymentModal!:()=>void
   const paymentModalDone=new Promise<void>(resolve=>{finishPaymentModal=resolve})
   const razorpay=new (window as any).Razorpay({
    key:payment.key,amount:payment.amount,currency:'INR',name:'Nila Collectionz',order_id:payment.razorpayOrderId,
    handler:async(response:any)=>{
     releaseStockReservation=false
     try{
      const verifyResponse=await fetch('/api/payments/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...response,accessToken})})
      const verification=await verifyResponse.json().catch(()=>({}))
      if(verifyResponse.ok&&verification.success){localStorage.removeItem('nila-cart');navigate(`/order-confirmation/${encodeURIComponent(confirmationOrderNumber)}`)}
      else setStatus(verification.error||'Payment verification failed. Your payment is being checked.')
     }catch{setStatus('Payment verification could not be confirmed. Your payment is being checked.')}
     finally{finishPaymentModal()}
    },
    modal:{ondismiss:()=>{
     if(releaseStockReservation)setStatus('Payment cancelled')
     finishPaymentModal()
    }}
   })
   razorpay.on('payment.failed',(result:any)=>{
    releaseStockReservation=true
    setStatus(result?.error?.description||'Payment failed. Please try again.')
    razorpay.close()
    finishPaymentModal()
   })
   razorpay.open()
   await paymentModalDone
  }catch(reason){
   notify('error',reason instanceof Error?reason.message:'Unable to place order.')
  }finally{
   if(releaseStockReservation&&orderId&&reservationToken){
    try{
     const releaseResponse=await fetch(`/api/orders/${encodeURIComponent(orderId)}/cancel-reservation`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({reservationToken,reason:'checkout_abandoned'})})
     if(!releaseResponse.ok)console.error(`Stock reservation release failed (${releaseResponse.status})`)
    }catch(error){console.error('Unable to release checkout stock reservation',error)}
   }
   submitInProgress.current=false
   setSubmitting(false)
  }
 }

 const subtotal=cart.reduce((sum,item)=>sum+Math.max(item.product.price,item.product.originalPrice??item.product.price)*item.quantity,0)
 const discount=cart.reduce((sum,item)=>sum+Math.max(0,(item.product.originalPrice??item.product.price)-item.product.price)*item.quantity,0)
 const shipping=currentQuote?currentQuote.shippingChargePaise/100:null
 const changePin=(value:string)=>{
  const next=value.replace(/\D/g,'').slice(0,6)
  if(next!==shippingPin){setQuoteState(null);setConfirmationKey('')}
  setShippingPin(next)
 }
 const changeShippingState=(state:string)=>{
  if(state!==shippingState){setQuoteState(null);setConfirmationKey('')}
  setShippingState(state)
  setAddressValid(checkoutAddressIsValid(formRef.current,state))
  if(!isIndianState(state))setSelectedDelivery(null)
  else if(!isStCourierAvailableInState(state))setSelectedDelivery('India Post')
 }
 const selectDeliveryMethod=(partner:DeliveryMethod)=>{
  if(!quoteOptions?.[partner]?.quote)return
  setSelectedDelivery(partner)
  setConfirmationKey('')
  setStatus('')
  setAddressValid(checkoutAddressIsValid(formRef.current,shippingState))
 }
 return <main className="page checkout-page">
  <div className="checkout-heading">
   <p className="checkout-kicker"><LockKeyhole/> SECURE CHECKOUT</p>
   <h1>Delivery Details</h1>
   <p>Complete your details for a smooth, secure delivery.</p>
  </div>
  <form ref={formRef} onSubmit={submit} onChange={()=>setAddressValid(checkoutAddressIsValid(formRef.current,shippingState))} className="checkout-layout">
   <div className="checkout-form-card">
    <div className="checkout-section-heading"><span>01</span><div><h2>Customer &amp; Shipping Address</h2><p>Where should we send your order?</p></div></div>
    <div className="checkout-fields">
     <label className="checkout-field checkout-field-full">Full Name<input required name="name" autoComplete="name" placeholder="Enter your full name"/></label>
     <label className="checkout-field">Phone Number<input required name="phone" type="tel" autoComplete="tel" placeholder="Mobile number, with or without +91"/></label>
     <label className="checkout-field">Email (optional)<input type="email" name="email" autoComplete="email" placeholder="you@example.com"/></label>
     <label className="checkout-field checkout-field-full">House / Flat &amp; Street Address<textarea required name="address" autoComplete="street-address" placeholder="House number, building and street"/></label>
     <label className="checkout-field">Landmark (optional)<input name="landmark" placeholder="Near a known location"/></label>
     <label className="checkout-field">City<input required name="city" autoComplete="address-level2" placeholder="City"/></label>
     <div className="checkout-field"><span id="checkout-state-label">State</span><SearchableStateDropdown value={shippingState} onChange={changeShippingState}/></div>
     <label className="checkout-field">PIN Code<input required name="pin" pattern="[0-9]{6}" inputMode="numeric" autoComplete="postal-code" placeholder="6-digit PIN" value={shippingPin} onChange={event=>changePin(event.target.value)}/></label>
    </div>
    <div className="checkout-section-heading checkout-delivery-heading"><span>02</span><div><h2>Delivery Method</h2><p>Choose your preferred delivery service.</p></div></div>
    <fieldset className="checkout-delivery-options">
     <legend className="sr-only">Delivery method</legend>
     {DELIVERY_METHODS.map(partner=>{
      const quote=quoteOptions?.[partner]?.quote
      const supportedForState=isIndianState(shippingState)&&(partner==='India Post'||isStCourierAvailableInState(shippingState))
      const loading=deliveryQuotePending&&supportedForState&&availableDeliveryMethods.includes(partner)
      const locationUnsupported=isIndianState(shippingState)&&!supportedForState
      const quoteFailed=Boolean(quoteOptions?.[partner]?.error)
      const Icon=partner==='ST Courier'?Truck:Mail
      return <label className={`checkout-delivery-option${deliveryMethod===partner?' active':''}${!quote||locationUnsupported?' unavailable':''}`} key={partner} aria-busy={loading}>
       <input type="radio" name="deliveryMethod" value={partner} required disabled={!quote||submitting} checked={deliveryMethod===partner} onChange={()=>selectDeliveryMethod(partner)}/>
       <span className="checkout-delivery-icon"><Icon aria-hidden="true"/></span>
       <span className="checkout-delivery-text"><strong>{partner}</strong><small>{quote?formatShippingINR(quote.shippingChargePaise):loading?<><span className="checkout-delivery-spinner" aria-hidden="true"/>Calculating…</>:locationUnsupported?'Unavailable for this state':quoteFailed?'Unavailable':'Quote required'}</small></span>
       <span className="checkout-delivery-radio" aria-hidden="true"/>
      </label>
     })}
    </fieldset>
    {!quoteKey&&<p className="checkout-shipping-prompt" role="status">Select your state and enter your PIN code to view available delivery options and shipping charges.</p>}
    <div className="checkout-section-heading checkout-payment-heading"><span>03</span><div><h2>Payment Method</h2><p>Choose how you would like to pay.</p></div></div>
    <fieldset className="checkout-payment-options">
     <legend className="sr-only">Payment method</legend>
     <label className="checkout-payment-option active"><input type="radio" name="payment" value="ONLINE" checked readOnly/><span className="checkout-payment-icon"><CreditCard aria-hidden="true"/></span><span className="checkout-payment-text"><strong>Pay Online</strong><small>UPI, cards and net banking</small></span><span className="checkout-payment-radio" aria-hidden="true"/></label>
    </fieldset>
    {status&&<p className="checkout-status" role="status">{status}</p>}
   </div>
   <aside className="checkout-summary">
    <p className="checkout-summary-eyebrow">YOUR ORDER</p>
    <h2>Order Summary</h2>
    <div className="checkout-products">{cart.map(item=>{
     const image=item.product.images?.find(entry=>entry.url)?.url
     const currentTotal=item.product.price*item.quantity
     const originalTotal=Math.max(item.product.price,item.product.originalPrice??item.product.price)*item.quantity
     return <div className="checkout-product" key={item.product._id}>{image?<img src={image} alt={item.product.name}/>:<span>NC</span>}<div><strong>{item.product.name}</strong><small>Qty: <span className="checkout-number">{item.quantity}</span></small></div><b className={originalTotal>currentTotal?'has-discount':''}>{originalTotal>currentTotal&&<del><span className="checkout-number">{formatINR(originalTotal)}</span></del>}<span className="checkout-number">{formatINR(currentTotal)}</span></b></div>
    })}</div>
    <div className="checkout-totals">
     <p><span>Subtotal</span><b><span className="checkout-number">{formatINR(subtotal)}</span></b></p>
     {discount>0&&<p className="checkout-discount"><span>Discount</span><b><span className="checkout-number">−{formatINR(discount)}</span></b></p>}
     <p><span>Delivery Method</span><b>{deliveryMethod||'Not selected'}</b></p>
     <p><span>Shipping Charges</span><b>{shipping!==null&&currentQuote?<span className="checkout-number">{formatShippingINR(currentQuote.shippingChargePaise)}</span>:'Quote required'}</b></p>
     <p className="checkout-total"><span>Total Payable</span><b><span className="checkout-number">{currentQuote?formatShippingINR(currentQuote.totalPaise):'Quote required'}</span></b></p>
    </div>
    <aside className="checkout-unboxing-notice"><Video aria-hidden="true"/><div><strong>Important: Unboxing Video Required</strong><p>Please record a complete, uninterrupted video before opening your sealed parcel. Show the shipping label, packaging, opening process, and product condition. This helps us review damage, incorrect, or missing-product concerns. If a video is unavailable, contact us; we also review other reliable evidence and applicable consumer rights.</p><Link to="/refund-and-cancellation-policy" target="_blank" rel="noopener noreferrer">Read the Refund &amp; Cancellation Policy</Link><p>For assistance, contact <Link to="/contact" target="_blank" rel="noopener noreferrer">customer support</Link>{support.supportPhone?<> at <a href={`tel:${support.supportPhone.replace(/[^\d+]/g,'')}`}>{support.supportPhone}</a></>:null}{support.contactEmail?<> or <a href={`mailto:${support.contactEmail}`}>{support.contactEmail}</a></>:null}.</p></div></aside>
    <div className="checkout-policy-acceptance">
     <label><input type="checkbox" name="policyAccepted" checked={policyAccepted} aria-describedby={policyError?'checkout-policy-error':undefined} onChange={event=>{setPolicyAccepted(event.target.checked);setPolicyError('')}}/><span>I have read and agree to the <Link to="/terms-and-conditions" target="_blank" rel="noopener noreferrer">Terms &amp; Conditions</Link>, <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>, <Link to="/refund-and-cancellation-policy" target="_blank" rel="noopener noreferrer">Refund &amp; Cancellation Policy</Link>, and <Link to="/shipping-and-delivery-policy" target="_blank" rel="noopener noreferrer">Shipping &amp; Delivery Policy</Link>.</span></label>
     {policyError&&<p id="checkout-policy-error" role="alert">{policyError}</p>}
    </div>
    <button className="checkout-place-order" type="submit" disabled={submitting||!addressValid||!deliveryMethod||!currentQuote||!policyAccepted}><LockKeyhole/> <span>{submitting?'Processing…':confirmationKey&&confirmationKey===selectionKey?'Confirm Updated Total & Pay':'Pay & Place Order'} <span className="checkout-number">· {currentQuote?formatShippingINR(currentQuote.totalPaise):'—'}</span></span></button>
    <p className="checkout-trust"><Truck/> Courier dispatch is arranged manually after order confirmation.</p>
   </aside>
  </form>
 </main>
}

function SimplePage({title,children}:{title:string;children:ReactNode}){const location=useLocation();const kind=location.pathname.startsWith('/contact')?'contact':location.pathname.startsWith('/about')?'about':'simple';return <main className={`page simple-page ${kind}-page`}><div className="simple-page-inner"><p className="eyebrow">Nila Collectionz</p><h1>{title}</h1><div className="simple-page-content">{children}</div></div></main>}

function ContactPage({support}:{support:PolicySupportSettings}){
 const maps=support.supportMapUrl
 const phoneHref=support.supportPhone.replace(/[^\d+]/g,'')
 const whatsappDigits=support.whatsappNumber.replace(/\D/g,'')
 const whatsapp=whatsappDigits?`https://wa.me/${whatsappDigits}?text=${encodeURIComponent('Hello Nila Collectionz, I would like product and order guidance.')}`:''
 const instagram=STORE_INSTAGRAM_URL
 return <main className="contact-page">
  <section className="contact-boutique" aria-labelledby="contact-title">
   <div className="contact-hero">
    <p className="contact-brand-label"><span/><b>NILA COLLECTIONZ</b><span/></p>
    <h1 id="contact-title">Get in Touch</h1>
    <div className="contact-divider" aria-hidden="true"><span/><i/><span/></div>
    <p>We would love to hear from you.</p>
   </div>
   <div className="contact-layout">
    <article className="boutique-location">
     <div className="boutique-image">
      <img src="/elegant-duo-floral-stands.png" alt="Couple beneath floral stage drapes"/>
     </div>
     <div className="boutique-location-copy">
      <h2>Visit Our Boutique</h2>
      <div className="boutique-divider" aria-hidden="true"><span/><i/><span/></div>
      <address>{support.address}</address>
      {maps&&<a className="boutique-directions" href={maps} target="_blank" rel="noreferrer"><MapPin aria-hidden="true"/>Get Directions<ArrowRight aria-hidden="true"/></a>}
     </div>
    </article>
    <div className="contact-options" aria-label="Contact options">
     {whatsapp&&<a className="contact-card" href={whatsapp} target="_blank" rel="noreferrer">
      <span className="contact-card-icon"><MessageCircle aria-hidden="true"/></span>
      <span className="contact-card-copy"><strong>WhatsApp</strong><small>Chat with our team.</small></span>
      <ChevronRight className="contact-card-arrow" aria-hidden="true"/>
     </a>}
     {support.supportPhone&&<a className="contact-card" href={`tel:${phoneHref}`}>
      <span className="contact-card-icon"><Phone aria-hidden="true"/></span>
      <span className="contact-card-copy"><strong>Call Us</strong><small>{support.supportPhone}</small></span>
      <ChevronRight className="contact-card-arrow" aria-hidden="true"/>
     </a>}
     {support.contactEmail&&<a className="contact-card" href={`mailto:${support.contactEmail}`}>
      <span className="contact-card-icon"><Mail aria-hidden="true"/></span>
      <span className="contact-card-copy"><strong>Email Us</strong><small>{support.contactEmail}</small></span>
      <ChevronRight className="contact-card-arrow" aria-hidden="true"/>
     </a>}
     <a className="contact-card" href={instagram} target="_blank" rel="noreferrer">
      <span className="contact-card-icon"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg></span>
      <span className="contact-card-copy"><strong>Instagram</strong><small>Explore our latest collections.</small></span>
      <ChevronRight className="contact-card-arrow" aria-hidden="true"/>
     </a>
     <a className="contact-card" href={STORE_FACEBOOK_URL} target="_blank" rel="noopener noreferrer">
      <span className="contact-card-icon"><FacebookIcon/></span>
      <span className="contact-card-copy"><strong>Facebook</strong><small>Follow Nila Collectionz on Facebook.</small></span>
      <ChevronRight className="contact-card-arrow" aria-hidden="true"/>
     </a>
    </div>
   </div>
  </section>
 </main>
}

function AboutPage(){
 return <main className="about-page">
  <section className="about-editorial" aria-labelledby="about-title">
   <div className="about-editorial-inner">
    <div className="about-hero-copy">
     <p className="about-brand-label"><span/><b>NILA COLLECTIONZ</b><span/></p>
     <h1 id="about-title">About Nila</h1>
     <div className="about-flourish" aria-hidden="true"><span/><i/><span/></div>
     <p className="about-lead">We celebrate the grace of cotton through sarees that feel elegant, comfortable and deeply rooted in Indian tradition.</p>
    </div>
    <div className="about-values">
     <article>
      <div className="about-feature-icon"><Shirt aria-hidden="true"/></div>
      <h2>Thoughtfully <br/>Curated</h2>
      <div className="about-card-divider" aria-hidden="true"><span/><i/><span/></div>
      <p>Selected for weave, comfort, finish and timeless everyday beauty.</p>
     </article>
     <article>
      <div className="about-feature-icon"><Flower2 aria-hidden="true"/></div>
      <h2>Rooted in <br/>Tradition</h2>
      <div className="about-card-divider" aria-hidden="true"><span/><i/><span/></div>
      <p>Honouring the artistry and heritage that make Indian cotton sarees enduring.</p>
     </article>
     <article>
      <div className="about-feature-icon"><Leaf aria-hidden="true"/></div>
      <h2>Made for <br/>Every Day</h2>
      <div className="about-card-divider" aria-hidden="true"><span/><i/><span/></div>
      <p>Beautiful pieces designed to feel effortless, wearable and distinctly yours.</p>
     </article>
    </div>
   </div>
  </section>
 </main>
}

function useScrollReveal(pathname:string){useEffect(()=>{const elements=document.querySelectorAll('[data-reveal]');const observer=new IntersectionObserver(entries=>{entries.forEach(entry=>{if(entry.isIntersecting){entry.target.classList.add('is-visible');observer.unobserve(entry.target)}})},{threshold:.12,rootMargin:'0px 0px -40px'});elements.forEach(element=>observer.observe(element));return()=>observer.disconnect()},[pathname])}

function ScrollToTop(){const {pathname}=useLocation();useEffect(()=>{window.history.scrollRestoration='manual';window.scrollTo(0,0);window.scrollTo({top:0,left:0,behavior:'instant' as ScrollBehavior})},[pathname]);return null}

export default function App(){const [cart,setCart]=useState<CartItem[]>(readCart);const [products,setProducts]=useState<Product[]>([]);const [productsStatus,setProductsStatus]=useState<'loading'|'ready'|'error'>('loading');const [searchOpen,setSearchOpen]=useState(false);const [bannerSlides,setBannerSlides]=useState<BannerSlide[]>(DEFAULT_BANNER_SLIDES);const [categoryImages,setCategoryImages]=useState<CategoryImage[]>(()=>normalizeCategoryImages(undefined));const [cartNotice,setCartNotice]=useState('');const [supportSettings,setSupportSettings]=useState(DEFAULT_POLICY_SUPPORT);const location=useLocation()
 useEffect(()=>{localStorage.setItem('nila-cart',JSON.stringify(cart))},[cart]);useEffect(()=>{
  let active=true
  const refreshProducts=async()=>{
   try{
    const response=await fetch('/api/products')
    if(!response.ok)throw new Error('Unable to refresh products')
    const items=await response.json()
    const refreshed:Product[]=Array.isArray(items)?items.filter((product:any)=>product&&product.name&&product.slug&&product.sku&&Number.isFinite(Number(product.price))&&Number.isInteger(Number(product.stockQuantity))).map((product:any)=>({...product,price:Number(product.price),stockQuantity:Number(product.stockQuantity),images:Array.isArray(product.images)?product.images.map((image:any)=>({...image,url:image?.key?`/api/images/${image.key}`:image?.url})):[]})): []
    if(!active)return
    setProducts(refreshed)
    setProductsStatus('ready')
    const latestById=new Map(refreshed.map(product=>[product._id,product]))
    setCart(current=>current.map(item=>({ ...item, product:latestById.get(item.product._id)||item.product })))
   }catch(error){console.error('Unable to refresh storefront product availability',error);if(active)setProductsStatus(current=>current==='ready'?'ready':'error')}
  }
  void refreshProducts()
  window.addEventListener('focus',refreshProducts)
  return()=>{active=false;window.removeEventListener('focus',refreshProducts)}
 },[location.pathname])
 useEffect(()=>{
  let active=true
  let settingsRequest:AbortController|null=null
  const applySettings=(settings:any)=>{
   if(Array.isArray(settings.banners)&&settings.banners.length)setBannerSlides(settings.banners)
   setCategoryImages(normalizeCategoryImages(settings.categoryImages))
   setSupportSettings(current=>({...current,...settings}))
  }
  const refreshSettings=()=>{
   settingsRequest?.abort()
   const controller=new AbortController()
   settingsRequest=controller
   void fetch('/api/settings',{cache:'no-store',signal:controller.signal}).then(response=>response.ok?response.json():Promise.reject(new Error('Unable to load store settings'))).then(settings=>{if(active&&!controller.signal.aborted)applySettings(settings)}).catch(error=>{if(active&&!controller.signal.aborted)console.error('Unable to load banner settings',error)})
  }
  const handleSettingsUpdated=(event:Event)=>{
   const detail=(event as CustomEvent<{banners?:BannerSlide[];categoryImages?:CategoryImage[]}>).detail
   settingsRequest?.abort()
   if(detail)applySettings(detail)
  }
  refreshSettings()
  window.addEventListener('focus',refreshSettings)
  window.addEventListener('nila:store-settings-updated',handleSettingsUpdated)
  return()=>{active=false;settingsRequest?.abort();window.removeEventListener('focus',refreshSettings);window.removeEventListener('nila:store-settings-updated',handleSettingsUpdated)}
 },[])
 useEffect(()=>{if(!cartNotice)return;const timer=window.setTimeout(()=>setCartNotice(''),2200);return()=>window.clearTimeout(timer)},[cartNotice])
 useEffect(()=>{updateStorefrontSeo(location.pathname,location.search,products,supportSettings,productsStatus==='ready')},[location.pathname,location.search,products,supportSettings,productsStatus])
 const navigate=useNavigate();const closeSearch=useCallback(()=>setSearchOpen(false),[]);const add=(p:Product,q=1)=>setCart(old=>{const found=old.find(i=>i.product._id===p._id);const next=found?old.map(i=>i.product._id===p._id?{...i,quantity:Math.min(i.quantity+q,p.stockQuantity)}:i):[...old,{product:p,quantity:Math.min(q,p.stockQuantity)}];localStorage.setItem('nila-cart',JSON.stringify(next));setCartNotice(`${p.name} added to cart`);return next});
 useScrollReveal(location.pathname)
 const isAdmin=location.pathname.startsWith('/admin')
 const showFloatingSocial=location.pathname==='/'||location.pathname.startsWith('/collections')||location.pathname.startsWith('/products/')||location.pathname.startsWith('/about')||location.pathname.startsWith('/contact')
 return <>
  <ScrollToTop/>
  {!isAdmin&&<Header cartCount={cart.reduce((n,i)=>n+i.quantity,0)} searchOpen={searchOpen} onOpenSearch={()=>setSearchOpen(true)}/>}
  <AdminToastProvider>
   <Routes><Route path="/" element={<Home products={products} onAdd={add} categoryImages={categoryImages}/>}/><Route path="/collections" element={<Collections products={products} onAdd={add} slides={bannerSlides} categoryImages={categoryImages}/>}/><Route path="/products/:slug" element={<ProductPage products={products} onAdd={(p,q)=>add(p,q)} loading={productsStatus==='loading'}/>}/><Route path="/about" element={<AboutPage/>}/><Route path="/contact" element={<ContactPage support={supportSettings}/>}/><Route path="/privacy-policy" element={<PolicyPage/>}/><Route path="/terms-and-conditions" element={<PolicyPage/>}/><Route path="/refund-and-cancellation-policy" element={<PolicyPage/>}/><Route path="/shipping-and-delivery-policy" element={<PolicyPage/>}/><Route path="/cart" element={<Cart cart={cart} setCart={setCart} onCheckout={()=>navigate('/checkout')}/>}/><Route path="/checkout" element={<Checkout cart={cart} support={supportSettings}/>}/><Route path="/order-confirmation/:orderId" element={<OrderConfirmation support={supportSettings}/>}/><Route path="/admin/*" element={<Admin/>}/></Routes>
  </AdminToastProvider>
  {searchOpen&&!isAdmin&&<GlobalSearch products={products} productsStatus={productsStatus} onClose={closeSearch}/>}
  {cartNotice&&!isAdmin&&<div className="cart-toast" role="status" aria-live="polite"><span>✓</span>{cartNotice}</div>}
  {!isAdmin&&<Footer support={supportSettings}/>}
  {!isAdmin&&location.pathname!=='/checkout'&&<MobileBottomNav cartCount={cart.reduce((n,i)=>n+i.quantity,0)}/>}
  {!isAdmin&&showFloatingSocial&&<FloatingSocialButtons/>}
 </>
}

