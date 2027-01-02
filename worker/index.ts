import { Hono } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { DurableObject } from 'cloudflare:workers'
import { calculateTotalWeightGrams, calculateWeightShippingCharge, isIndianState, isNonNegativeInteger, isPinCode, isPositiveInteger, isShippingPartner, isShippingPartnerAvailableInState, type IndianState, type ShippingPartner } from './shipping.js'
import { DEFAULT_POLICY_SUPPORT, POLICY_DEFINITIONS, POLICY_IDS, POLICY_EFFECTIVE_DATE, POLICY_VERSION, type PolicySupportSettings } from '../src/policy-content.js'
import { normalizeIndianMobile } from '../src/indian-mobile.js'
import { assignSequentialDisplayNumbers, formatSequentialOrderNumber } from '../src/order-numbers.js'
import { ADMIN_SESSION_AUDIENCE, ADMIN_SESSION_ISSUER, ADMIN_SESSION_LIFETIME_SECONDS, configuredAdminSessionSecret, createAdminSessionJwt, isCanonicalAdminOrigin, requireCloudflareAccess, verifyAdminSessionJwt, type AdminSessionClaims } from './admin-auth.js'
import { SEO_ORIGIN, renderMerchantFeed, renderSeoDocument, renderSitemap, renderSitemapIndex, type SeoProduct, type SitemapEntry } from './seo.js'
import { createPublicSeoPage, getSeoProductCategory, productSitemapEntries, sitemapCategoryPaths, sitemapLastModified } from './seo-pages.js'
import { configuredProductCategoryIds, isProductCategoryAllowed } from './product-categories.js'

export interface Env {
  ASSETS: Fetcher
  PRODUCT_IMAGES: R2Bucket
  AppDatabase: DurableObjectNamespace
  JWT_SECRET?: string
  CF_ACCESS_AUD?: string
  CF_ACCESS_TEAM_DOMAIN?: string
  ADMIN_ALLOWED_EMAILS?: string
  CF_ACCESS_LOCAL_DEV_BYPASS?: string
  ADMIN_USERNAME?: string
  ADMIN_PASSWORD?: string
  RAZORPAY_KEY_ID: string
  RAZORPAY_KEY_SECRET: string
  RAZORPAY_WEBHOOK_SECRET?: string
  R2_PUBLIC_URL: string
  RESEND_API_KEY?: string
  NOTIFICATION_FROM_EMAIL?: string
}

type Bindings = Env
type AdminUserRecord={_id:string;email?:string;username?:string;role?:string;passwordHash?:string;sessionVersion?:number;isActive?:boolean}
type AdminSessionRecord={_id:string;adminUserId?:string;sessionVersion?:number;expiresAt:number}
const app = new Hono<{ Bindings: Bindings; Variables:{adminUser:AdminUserRecord;adminSession:AdminSessionRecord} }>()

const normalizeEmail=(value:unknown)=>String(value??'').trim().toLowerCase()
const sameText=(left:unknown,right:unknown)=>String(left??'').trim().toLocaleLowerCase()===String(right??'').trim().toLocaleLowerCase()
const sanitizeRazorpayLogText=(value:unknown,sensitiveValues:unknown[]=[]):string=>{
 const redactable=sensitiveValues.filter((entry):entry is string=>typeof entry==='string'&&entry.length>2)
 let text=Array.from(String(value??'').replace(/[\r\n\t]/g,' ')).filter(character=>{
  const code=character.charCodeAt(0)
  return code>=32&&code!==127
 }).join('').replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,'[redacted-email]').replace(/\b(?:\+?91[\s-]?)?[6-9]\d(?:[\s-]?\d){8}\b/g,'[redacted-phone]').replace(/\bBearer\s+\S+/gi,'Bearer [redacted]').replace(/\b[A-Za-z0-9_-]{32,}\b/g,'[redacted-token]')
 if(redactable.length)text=text.replace(new RegExp(redactable.map(entry=>entry.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|'),'gi'),'[redacted]')
 return text.replace(/\s+/g,' ').trim().slice(0,300)
}

export class AppDatabase extends DurableObject<Env> {
  private loadDocuments(collection:string) {
    return this.ctx.storage.sql.exec('SELECT id, data FROM documents WHERE collection = ?',collection).toArray().map((row:any)=>JSON.parse(String(row.data)))
  }

  private saveDocument(collection:string,document:any) {
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO documents (collection, id, data) VALUES (?, ?, ?)',collection,String(document._id),JSON.stringify(document))
  }

  private migrateOrderDisplayNumbers() {
    this.ctx.storage.transactionSync(()=>{
      const migrationId='order-display-numbers-v1'
      const completed=this.ctx.storage.sql.exec('SELECT migration_id FROM migration_state WHERE migration_id = ?',migrationId).toArray()
      if(completed.length)return
      const orders=assignSequentialDisplayNumbers(this.loadDocuments('orders'))
      orders.forEach((order:any)=>this.saveDocument('orders',order))
      this.ctx.storage.sql.exec('INSERT OR REPLACE INTO order_number_counters (name, next_value) VALUES (?, ?)','customer-facing',orders.length+1)
      this.ctx.storage.sql.exec('INSERT INTO migration_state (migration_id, completed_at, details) VALUES (?, ?, ?)',migrationId,new Date().toISOString(),JSON.stringify({assigned:orders.length}))
    })
  }

  private recordInventoryMovement(movement:any) {
    const transaction={_id:movement._id||crypto.randomUUID(),createdAt:movement.createdAt||new Date().toISOString(),...movement}
    this.ctx.storage.sql.exec('INSERT OR IGNORE INTO inventory_movements (movement_id, product_id, movement_type, created_at, data) VALUES (?, ?, ?, ?, ?)',String(transaction._id),String(transaction.productId),String(transaction.movementType),String(transaction.createdAt),JSON.stringify(transaction))
    return transaction
  }

  private customerForMobile(normalizedMobile:string) {
    const indexed=this.ctx.storage.sql.exec('SELECT customer_id FROM customer_mobile_index WHERE normalized_mobile = ?',normalizedMobile).toArray()[0]
    if(indexed)return this.loadDocuments('customers').find((customer:any)=>customer._id===String(indexed.customer_id))||null
    const matching=this.loadDocuments('customers').filter((customer:any)=>normalizeIndianMobile(customer.normalizedMobile||customer.mobileNumber||customer.phone)===normalizedMobile)
    if(!matching.length)return null
    matching.sort((left:any,right:any)=>String(left.createdAt||'').localeCompare(String(right.createdAt||'')))
    const customer=matching[0]
    this.ctx.storage.sql.exec('INSERT OR IGNORE INTO customer_mobile_index (normalized_mobile, customer_id) VALUES (?, ?)',normalizedMobile,String(customer._id))
    return customer
  }

  private upsertCustomerFromOrder(order:any) {
    const source=order.customer||{}
    const normalizedMobile=normalizeIndianMobile(source.phone||source.mobileNumber)
    if(!normalizedMobile)return{success:false,reason:'invalid-phone'}
    const email=normalizeEmail(source.email)
    const name=String(source.name||'').trim()
    const now=String(order.createdAt||new Date().toISOString())
    let customer=this.customerForMobile(normalizedMobile)
    if(!customer){
      customer={_id:crypto.randomUUID(),normalizedMobile,mobileNumber:normalizedMobile,name,email:email||undefined,addresses:[],needsReview:false,reviewFlags:[],firstOrderAt:now,latestOrderAt:now,totalOrders:0,completedOrders:0,cancelledOrders:0,totalAmountSpent:0,createdAt:now,updatedAt:now}
      this.ctx.storage.sql.exec('INSERT INTO customer_mobile_index (normalized_mobile, customer_id) VALUES (?, ?)',normalizedMobile,String(customer._id))
    }else{
      const flags=Array.isArray(customer.reviewFlags)?customer.reviewFlags:[]
      if(customer.name&&name&&!sameText(customer.name,name)&&!flags.includes('Name differs across orders'))flags.push('Name differs across orders')
      if(customer.email&&email&&!sameText(customer.email,email)&&!flags.includes('Email differs across orders'))flags.push('Email differs across orders')
      customer.reviewFlags=flags
      customer.needsReview=flags.length>0
      if(!customer.name&&name)customer.name=name
      if(!customer.email&&email)customer.email=email
      customer.mobileNumber=normalizedMobile
    }
    const address={name,address:String(source.address||'').trim(),landmark:String(source.landmark||'').trim(),city:String(source.city||'').trim(),district:String(source.district||'').trim(),state:String(source.state||'').trim(),pin:String(source.pin||'').trim(),billingAddress:String(source.billingAddress||'').trim()}
    if(Object.values(address).some(value=>value)){
      const addressKey=JSON.stringify(Object.values(address).map(value=>String(value).trim().toLowerCase()))
      const addresses=Array.isArray(customer.addresses)?customer.addresses:[]
      const existing=addresses.find((entry:any)=>JSON.stringify([entry.name,entry.address,entry.landmark,entry.city,entry.district,entry.state,entry.pin,entry.billingAddress].map((value:any)=>String(value||'').trim().toLowerCase()))===addressKey)
      if(existing)existing.lastUsedAt=now
      else addresses.push({_id:crypto.randomUUID(),...address,createdAt:now,lastUsedAt:now})
      customer.addresses=addresses
    }
    customer.latestOrderAt=now
    customer.updatedAt=new Date().toISOString()
    this.saveDocument('customers',customer)
    return{success:true,customer}
  }

  private refreshCustomerMetrics(customerId:string) {
    const customer=this.loadDocuments('customers').find((entry:any)=>entry._id===customerId)
    if(!customer)return
    const orders=this.loadDocuments('orders').filter((order:any)=>order.customerId===customerId)
    const orderDates=orders.map((order:any)=>String(order.createdAt||'')).filter(Boolean).sort()
    customer.totalOrders=orders.length
    customer.completedOrders=orders.filter((order:any)=>String(order.orderStatus||'').toLowerCase()==='delivered').length
    customer.cancelledOrders=orders.filter((order:any)=>String(order.orderStatus||'').toLowerCase()==='cancelled').length
    customer.totalAmountSpent=orders.reduce((total:number,order:any)=>{
      const paid=['paid','collected'].includes(String(order.paymentStatus||'').toLowerCase())
      return total+(paid?Math.max(0,Number(order.total||0)-Number(order.refundedAmount||0)):0)
    },0)
    if(orderDates.length){customer.firstOrderAt=orderDates[0];customer.latestOrderAt=orderDates[orderDates.length-1]}
    customer.updatedAt=new Date().toISOString()
    this.saveDocument('customers',customer)
  }

  private releaseOrderStock(order:any,reason:string,now:number) {
    if(!order.stockReserved||order.paymentStatus==='Paid')return []
    const products=this.loadDocuments('products')
    const restocked:any[]=[]
    for(const item of Array.isArray(order.items)?order.items:[]){
      const quantity=Number(item.quantity)
      const product=products.find((entry:any)=>entry._id===item.productId)
      if(!product||!Number.isSafeInteger(quantity)||quantity<1)continue
      const previousStock=Number(product.stockQuantity||0)
      const stockQuantity=previousStock+quantity
      if(!Number.isSafeInteger(stockQuantity))continue
      product.stockQuantity=stockQuantity
      product.updatedAt=new Date(now).toISOString()
      this.saveDocument('products',product)
      this.recordInventoryMovement({productId:product._id,productName:product.name,sku:product.sku,movementType:reason==='cancelled'?'Order Cancellation':'Reservation Release',quantityChanged:quantity,previousStock,updatedStock:stockQuantity,referenceOrderId:order.orderNumber||order._id,reason:reason==='expired'?'Checkout reservation expired':reason==='cancelled'?'Order cancelled':'Checkout reservation released',adminId:undefined,createdAt:new Date(now).toISOString()})
      if(previousStock===0&&stockQuantity>0&&product.isActive)restocked.push({...product,notificationOrigin:order.notificationOrigin})
    }
    order.stockReserved=false
    order.stockReservationReleased=true
    order.stockReservationExpiresAt=null
    order.stockReservationReleaseReason=reason
    order.updatedAt=new Date(now).toISOString()
    if(reason==='expired'){order.paymentStatus='Expired';order.orderStatus='Cancelled'}
    else if(['cancelled','payment_failed','checkout_abandoned'].includes(reason)&&order.paymentStatus==='Pending'){order.paymentStatus='Cancelled';order.orderStatus='Cancelled'}
    this.saveDocument('orders',order)
    if(order.customerId)this.refreshCustomerMetrics(String(order.customerId))
    return restocked
  }

  private releaseExpiredReservations(now:number) {
    const restocked:any[]=[]
    for(const order of this.loadDocuments('orders')){
      if(order.stockReserved&&Number(order.stockReservationExpiresAt)<=now)restocked.push(...this.releaseOrderStock(order,'expired',now))
    }
    return restocked
  }

  private nextReservationExpiry() {
    const expirations=this.loadDocuments('orders').filter((order:any)=>order.stockReserved).map((order:any)=>Number(order.stockReservationExpiresAt)).filter((time:number)=>Number.isFinite(time))
    return expirations.length?Math.min(...expirations):null
  }

  async alarm() {
    const result=this.ctx.storage.transactionSync(()=>{
      const restocked=this.releaseExpiredReservations(Date.now())
      return{restocked,next:this.nextReservationExpiry()}
    })
    if(result.next!==null)await this.ctx.storage.setAlarm(result.next)
    for(const product of result.restocked)await sendRestockNotifications(this.env,product,product.notificationOrigin)
  }

  async fetch(request: Request) {
    this.ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS documents (collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (collection, id))`)
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS customer_mobile_index (normalized_mobile TEXT PRIMARY KEY, customer_id TEXT NOT NULL UNIQUE)')
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS inventory_movements (movement_id TEXT PRIMARY KEY, product_id TEXT NOT NULL, movement_type TEXT NOT NULL, created_at TEXT NOT NULL, data TEXT NOT NULL)')
    this.ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS inventory_movements_created_at_idx ON inventory_movements(created_at)')
    this.ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS inventory_movements_product_id_idx ON inventory_movements(product_id)')
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS security_rate_limits (key TEXT PRIMARY KEY, window_started_at INTEGER NOT NULL, attempts INTEGER NOT NULL)')
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS migration_state (migration_id TEXT PRIMARY KEY, completed_at TEXT NOT NULL, details TEXT NOT NULL)')
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS order_number_counters (name TEXT PRIMARY KEY, next_value INTEGER NOT NULL CHECK (next_value > 0))')
    this.ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS shipping_label_print_events (event_id TEXT PRIMARY KEY, order_id TEXT NOT NULL, batch_id TEXT NOT NULL, printed_at TEXT NOT NULL, printed_by TEXT NOT NULL, action TEXT NOT NULL CHECK(action IN (\'print\', \'reprint\', \'manual_confirmation\')), data TEXT NOT NULL, UNIQUE(batch_id, order_id))')
    this.ctx.storage.sql.exec('CREATE INDEX IF NOT EXISTS shipping_label_print_events_order_idx ON shipping_label_print_events(order_id, printed_at DESC)')
    this.migrateOrderDisplayNumbers()
    const payload = await request.json() as { operation:string; args:any[] }
    const [collectionName, query={}, options={}] = payload.args

    const rows = this.ctx.storage.sql.exec('SELECT id, data FROM documents WHERE collection = ?', collectionName).toArray()
    let documents = rows.map((row:any) => JSON.parse(String(row.data)))

    const matches = (document:any, filter:any):boolean => {
      if (!filter || typeof filter !== 'object') return true
      if (Array.isArray(filter.$or)) return filter.$or.some((item:any) => matches(document,item))
      return Object.entries(filter).every(([key,value]) => {
        if (key === '$or') return true
        const actual=document?.[key]
        if (value && typeof value === 'object' && '$lte' in value) return Number(actual)<=Number(value.$lte)
        if (value && typeof value === 'object' && '$regex' in value) { const regexValue=value as {$regex:string;$options?:string}; return new RegExp(String(regexValue.$regex),String(regexValue.$options||'')).test(String(actual||'')) }
        return actual===value
      })
    }

    let result:any
    switch (payload.operation) {
      case 'createInitialAdmin': {
        result=this.ctx.storage.transactionSync(()=>{
          if(this.loadDocuments('adminUsers').length)return{success:false,reason:'already-exists'}
          const user=payload.args[1]
          if(!user?._id||!user.username||!user.passwordHash||user.isActive!==true)return{success:false,reason:'invalid'}
          this.saveDocument('adminUsers',user)
          return{success:true}
        })
        break
      }
      case 'migrateCustomers': {
        result=this.ctx.storage.transactionSync(()=>{
          const migrationId='customer-history-v1'
          const completed=this.ctx.storage.sql.exec('SELECT details FROM migration_state WHERE migration_id = ?',migrationId).toArray()[0]
          if(completed)return{...JSON.parse(String(completed.details)),alreadyCompleted:true}
          const orders=this.loadDocuments('orders')
          const customers=this.loadDocuments('customers')
          for(const order of orders)this.saveDocument('customerMigrationBackups',{_id:`order-${order._id}`,migrationId,recordType:'order',snapshot:JSON.parse(JSON.stringify(order)),createdAt:new Date().toISOString()})
          for(const customer of customers)this.saveDocument('customerMigrationBackups',{_id:`customer-${customer._id}`,migrationId,recordType:'customer',snapshot:JSON.parse(JSON.stringify(customer)),createdAt:new Date().toISOString()})
          const grouped=new Map<string,any[]>()
          const issues:any[]=[]
          for(const order of orders){
            const normalizedMobile=normalizeIndianMobile(order.customer?.phone||order.customer?.mobileNumber)
            if(!normalizedMobile){issues.push({_id:`order-${order._id}`,orderId:order.orderNumber||order._id,reason:'Missing or invalid Indian mobile number',phone:order.customer?.phone||order.customer?.mobileNumber||''});continue}
            const group=grouped.get(normalizedMobile)||[]
            group.push(order)
            grouped.set(normalizedMobile,group)
          }
          let linkedOrders=0
          for(const [normalizedMobile,group] of grouped){
            group.sort((left:any,right:any)=>String(left.createdAt||'').localeCompare(String(right.createdAt||'')))
            let customer=this.customerForMobile(normalizedMobile)
            if(!customer){
              const created=this.upsertCustomerFromOrder(group[0])
              if(!created.success)continue
              customer=created.customer
            }
            for(const order of group){
              if(order.customerId&&order.customerId!==customer._id){
                issues.push({_id:`order-${order._id}`,orderId:order.orderNumber||order._id,reason:'Existing customer link conflicts with normalized mobile',customerId:order.customerId,normalizedMobile})
                customer.needsReview=true
                customer.reviewFlags=Array.from(new Set([...(customer.reviewFlags||[]),'Historical order has a conflicting customer link']))
                this.saveDocument('customers',customer)
              }else{
                order.customerId=customer._id
                order.customerMigrationStatus='linked'
                this.saveDocument('orders',order)
                const updated=this.upsertCustomerFromOrder(order)
                if(updated.success)customer=updated.customer
                linkedOrders++
              }
            }
            this.refreshCustomerMetrics(String(customer._id))
          }
          for(const issue of issues)this.saveDocument('customerMigrationIssues',{...issue,migrationId,createdAt:new Date().toISOString(),resolved:false})
          const details={backupOrders:orders.length,backupCustomers:customers.length,linkedOrders,customersCreated:this.loadDocuments('customers').length-customers.length,reviewRequired:issues.length}
          this.ctx.storage.sql.exec('INSERT INTO migration_state (migration_id, completed_at, details) VALUES (?, ?, ?)',migrationId,new Date().toISOString(),JSON.stringify(details))
          return details
        })
        break
      }
      case 'createProduct': {
        result=this.ctx.storage.transactionSync(()=>{
          const product=payload.args[1]
          if(!product?._id)return{success:false,reason:'invalid'}
          this.saveDocument('products',product)
          this.recordInventoryMovement({productId:product._id,productName:product.name,sku:product.sku,movementType:'Opening Stock',quantityChanged:Number(product.stockQuantity||0),previousStock:0,updatedStock:Number(product.stockQuantity||0),reason:'Initial product stock recorded at product creation',createdAt:product.createdAt||new Date().toISOString()})
          return{success:true}
        })
        break
      }
      case 'updateCustomer': {
        result=this.ctx.storage.transactionSync(()=>{
          const customerId=String(payload.args[1]||'')
          const updates=payload.args[2]||{}
          const actor=String(payload.args[3]||'')
          const customer=this.loadDocuments('customers').find((entry:any)=>entry._id===customerId)
          if(!customer)return{success:false,reason:'not-found'}
          const normalizedMobile=normalizeIndianMobile(updates.mobileNumber)
          if(!normalizedMobile)return{success:false,reason:'invalid-mobile'}
          const indexed=this.ctx.storage.sql.exec('SELECT customer_id FROM customer_mobile_index WHERE normalized_mobile = ?',normalizedMobile).toArray()[0]
          if(indexed&&String(indexed.customer_id)!==customerId)return{success:false,reason:'duplicate-mobile'}
          const previousMobile=normalizeIndianMobile(customer.normalizedMobile||customer.mobileNumber)
          if(previousMobile&&previousMobile!==normalizedMobile)this.ctx.storage.sql.exec('DELETE FROM customer_mobile_index WHERE normalized_mobile = ? AND customer_id = ?',previousMobile,customerId)
          this.ctx.storage.sql.exec('INSERT OR REPLACE INTO customer_mobile_index (normalized_mobile, customer_id) VALUES (?, ?)',normalizedMobile,customerId)
          customer.name=String(updates.name||'').trim()
          customer.normalizedMobile=normalizedMobile
          customer.mobileNumber=normalizedMobile
          customer.email=normalizeEmail(updates.email)||undefined
          customer.needsReview=false
          customer.reviewFlags=[]
          customer.updatedAt=new Date().toISOString()
          this.saveDocument('customers',customer)
          this.saveDocument('adminSecurityAudit',{_id:crypto.randomUUID(),adminId:actor,event:'customer_contact_updated',targetId:customerId,createdAt:new Date().toISOString()})
          return{success:true,customer}
        })
        break
      }
      case 'consumeRateLimit': {
        result=this.ctx.storage.transactionSync(()=>{
          const key=String(payload.args[1]||'')
          const now=Number(payload.args[2])
          const windowMs=Number(payload.args[3])
          const maxAttempts=Number(payload.args[4])
          const current=this.ctx.storage.sql.exec('SELECT window_started_at, attempts FROM security_rate_limits WHERE key = ?',key).toArray()[0]
          if(current&&now-Number(current.window_started_at)<windowMs&&Number(current.attempts)>=maxAttempts)return{allowed:false,retryAfterMs:windowMs-(now-Number(current.window_started_at))}
          const windowStarted=current&&now-Number(current.window_started_at)<windowMs?Number(current.window_started_at):now
          const attempts=current&&windowStarted===Number(current.window_started_at)?Number(current.attempts)+1:1
          this.ctx.storage.sql.exec('INSERT OR REPLACE INTO security_rate_limits (key, window_started_at, attempts) VALUES (?, ?, ?)',key,windowStarted,attempts)
          return{allowed:true,attempts}
        })
        break
      }
      case 'changeAdminPassword': {
        result=this.ctx.storage.transactionSync(()=>{
          const adminId=String(payload.args[1]||'')
          const expectedHash=String(payload.args[2]||'')
          const passwordHash=String(payload.args[3]||'')
          const user=this.loadDocuments('adminUsers').find((entry:any)=>entry._id===adminId)
          if(!user)return{success:false,reason:'not-found'}
          if(user.passwordHash!==expectedHash)return{success:false,reason:'changed'}
          user.passwordHash=passwordHash
          user.sessionVersion=(Number(user.sessionVersion)||0)+1
          user.updatedAt=new Date().toISOString()
          this.saveDocument('adminUsers',user)
          for(const session of this.loadDocuments('adminSessions'))if(session.adminUserId===adminId)this.ctx.storage.sql.exec('DELETE FROM documents WHERE collection = ? AND id = ?','adminSessions',String(session._id))
          this.saveDocument('adminSecurityAudit',{_id:crypto.randomUUID(),adminId,event:'admin_password_changed',createdAt:new Date().toISOString()})
          this.ctx.storage.sql.exec('DELETE FROM security_rate_limits WHERE key = ?',`password-change:${adminId}`)
          return{success:true}
        })
        break
      }
      case 'initializeInventoryLedger': {
        result=this.ctx.storage.transactionSync(()=>{
          const key='inventory-opening-v1'
          const initialized=this.ctx.storage.sql.exec('SELECT migration_id FROM migration_state WHERE migration_id = ?',key).toArray()[0]
          if(initialized)return{alreadyInitialized:true}
          const products=this.loadDocuments('products')
          const reserved=new Map<string,number>()
          for(const order of this.loadDocuments('orders'))if(order.stockReserved)for(const item of order.items||[])reserved.set(String(item.productId),(reserved.get(String(item.productId))||0)+Number(item.quantity||0))
          for(const product of products){
            const existing=this.ctx.storage.sql.exec('SELECT movement_id FROM inventory_movements WHERE product_id = ? AND movement_type = ?',String(product._id),'Opening Stock').toArray()[0]
            if(existing)continue
            const available=Number(product.stockQuantity||0)
            const opening=available+(reserved.get(String(product._id))||0)
            this.recordInventoryMovement({productId:product._id,productName:product.name,sku:product.sku,movementType:'Opening Stock',quantityChanged:opening,previousStock:0,updatedStock:opening,reason:'Verified physical stock at inventory ledger initialization',createdAt:new Date().toISOString()})
          }
          this.ctx.storage.sql.exec('INSERT INTO migration_state (migration_id, completed_at, details) VALUES (?, ?, ?)',key,new Date().toISOString(),JSON.stringify({products:products.length}))
          return{initialized:true,products:products.length}
        })
        break
      }
      case 'listInventoryMovements': {
        const filters=payload.args[1]||{}
        const clauses:string[]=[]
        const values:any[]=[]
        if(filters.productId){clauses.push('product_id = ?');values.push(String(filters.productId))}
        if(filters.movementType){clauses.push('movement_type = ?');values.push(String(filters.movementType))}
        if(filters.from){clauses.push('created_at >= ?');values.push(String(filters.from))}
        if(filters.to){clauses.push('created_at <= ?');values.push(String(filters.to))}
        const where=clauses.length?` WHERE ${clauses.join(' AND ')}`:''
        const limit=Math.min(500,Math.max(1,Number(filters.limit)||100))
        const offset=Math.max(0,Number(filters.offset)||0)
        const rows=filters.all?this.ctx.storage.sql.exec(`SELECT data FROM inventory_movements${where} ORDER BY created_at DESC`,...values).toArray():this.ctx.storage.sql.exec(`SELECT data FROM inventory_movements${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,...values,limit,offset).toArray()
        result=rows.map((row:any)=>JSON.parse(String(row.data)))
        break
      }
      case 'confirmShippingLabelPrints': {
        const [orderIds,batchId,printedBy,requestedAction]=payload.args
        if(!Array.isArray(orderIds)||!orderIds.length||!String(batchId||'').trim()||!String(printedBy||'').trim()||!['print','manual_confirmation'].includes(requestedAction)){
          result={success:false,reason:'invalid-request'}
          break
        }
        result=this.ctx.storage.transactionSync(()=>{
          const orders=this.loadDocuments('orders')
          const selected=orderIds.map((id:string)=>orders.find((order:any)=>String(order._id)===String(id)))
          if(selected.some((order:any)=>!order))return{success:false,reason:'order-not-found'}
          if(selected.some((order:any)=>String(order.orderStatus||'').toLowerCase()==='cancelled'))return{success:false,reason:'cancelled-order'}
          const confirmed:any[]=[]
          const alreadyConfirmed:string[]=[]
          for(const order of selected){
            const existing=this.ctx.storage.sql.exec('SELECT data FROM shipping_label_print_events WHERE batch_id = ? AND order_id = ?',String(batchId),String(order._id)).toArray()[0] as any
            if(existing){alreadyConfirmed.push(String(order._id));continue}
            const previousCount=Math.max(0,Number(order.shippingLabelPrintCount||0))
            const printedAt=new Date().toISOString()
            const event={id:crypto.randomUUID(),orderId:String(order._id),batchId:String(batchId),printedAt,printedBy:String(printedBy),action:requestedAction==='manual_confirmation'?'manual_confirmation':previousCount===0?'print':'reprint'}
            const updated={...order,shippingLabelPrintCount:previousCount+1,shippingLabelFirstPrintedAt:order.shippingLabelFirstPrintedAt||printedAt,shippingLabelLastPrintedAt:printedAt,shippingLabelLastPrintedBy:String(printedBy)}
            this.saveDocument('orders',updated)
            this.ctx.storage.sql.exec('INSERT INTO shipping_label_print_events (event_id, order_id, batch_id, printed_at, printed_by, action, data) VALUES (?, ?, ?, ?, ?, ?, ?)',event.id,event.orderId,event.batchId,event.printedAt,event.printedBy,event.action,JSON.stringify(event))
            confirmed.push(event)
          }
          return{success:true,confirmed,alreadyConfirmed}
        })
        break
      }
      case 'getShippingLabelPrintHistory': {
        const orderId=String(payload.args[0]||'')
        result=this.ctx.storage.sql.exec('SELECT data FROM shipping_label_print_events WHERE order_id = ? ORDER BY printed_at DESC, event_id DESC',orderId).toArray().map((row:any)=>JSON.parse(String(row.data)))
        break
      }
      case 'find': {
        documents=documents.filter((document:any)=>matches(document,query))
        if (options.sort) {
          const [[field,direction]] = Object.entries(options.sort)
          documents.sort((a:any,b:any)=>String(a[field]||'').localeCompare(String(b[field]||''))*Number(direction||1))
        }
        result=documents
        break
      }
      case 'findOne': result=documents.find((document:any)=>matches(document,query))||null; break
      case 'insertOne': {
        const input=payload.args[1]||{}
        const document={...input,_id:(input._id||crypto.randomUUID())}
        const id=String(document._id)
        this.ctx.storage.sql.exec('INSERT OR REPLACE INTO documents (collection, id, data) VALUES (?, ?, ?)',collectionName,id,JSON.stringify(document))
        result={insertedId:id,acknowledged:true}
        break
      }
      case 'updateOne': {
        const filter=payload.args[1]||{}
        const updatePayload=payload.args[2]||{}
        const document=documents.find((item:any)=>matches(item,filter))
        if (document) {
          const updates=updatePayload.$set||updatePayload
          const updated={...document,...updates,_id:document._id}
          this.ctx.storage.sql.exec('UPDATE documents SET data = ? WHERE collection = ? AND id = ?',JSON.stringify(updated),collectionName,String(document._id))
        }
        result={acknowledged:true,matchedCount:document?1:0}
        break
      }
      case 'migrateShippingRates': {
        const current=documents.find((document:any)=>String(document._id)==='primary')
        if(!current||current.rateUnit==='per-kg'){
          result=current||null
          break
        }
        const now=new Date().toISOString()
        const migrated:any={...current,_id:'primary',rateUnit:'per-kg',rateConfigurationVersion:3,ratesPerKgPaise:payload.args[1],updatedAt:now}
        if(current.rateUnit!=='per-kg')migrated.shippingRateMigratedAt=now
        delete migrated.rates
        delete migrated.ratesPerSareePaise
        delete migrated.legacyWeightRates
        this.ctx.storage.sql.exec('UPDATE documents SET data = ? WHERE collection = ? AND id = ?',JSON.stringify(migrated),collectionName,'primary')
        result=migrated
        break
      }
      case 'setShippingRates': {
        const current=documents.find((document:any)=>String(document._id)==='primary')
        if(!current){
          result=null
          break
        }
        const updated:any={...current,rateUnit:'per-kg',rateConfigurationVersion:3,ratesPerKgPaise:payload.args[1],updatedAt:new Date().toISOString()}
        delete updated.rates
        delete updated.ratesPerSareePaise
        delete updated.legacyWeightRates
        this.ctx.storage.sql.exec('UPDATE documents SET data = ? WHERE collection = ? AND id = ?',JSON.stringify(updated),collectionName,'primary')
        result=updated
        break
      }
      case 'adjustStock': {
        result=this.ctx.storage.transactionSync(()=>{
          const restocked=this.releaseExpiredReservations(Date.now())
          const productId=String(payload.args[1]||'')
          const action=payload.args[2]
          const quantity=Number(payload.args[3])
          const expectedStock=Number(payload.args[4])
          const product=this.loadDocuments('products').find((entry:any)=>entry._id===productId)
          if(!product)return{success:false,reason:'not-found',restocked}
          const currentStock=Number(product.stockQuantity||0)
          if(!Number.isSafeInteger(quantity)||quantity<=0||!Number.isSafeInteger(expectedStock)||expectedStock<0||(action!=='add'&&action!=='remove'))return{success:false,reason:'invalid',currentStock,restocked}
          if(currentStock!==expectedStock)return{success:false,reason:'stock-changed',currentStock,restocked}
          if(action==='remove'&&quantity>currentStock)return{success:false,reason:'insufficient-stock',currentStock,restocked}
          const stockQuantity=action==='add'?currentStock+quantity:currentStock-quantity
          if(!Number.isSafeInteger(stockQuantity)||stockQuantity<0)return{success:false,reason:'invalid',currentStock,restocked}
          product.stockQuantity=stockQuantity
          product.updatedAt=new Date().toISOString()
          this.saveDocument('products',product)
          this.recordInventoryMovement({productId:product._id,productName:product.name,sku:product.sku,movementType:action==='add'?'Stock Added':'Manual Stock Reduction',quantityChanged:action==='add'?quantity:-quantity,previousStock:currentStock,updatedStock:stockQuantity,reason:String(payload.args[5]||'Admin stock adjustment'),adminId:payload.args[6]||undefined,createdAt:new Date().toISOString()})
          if(currentStock===0&&stockQuantity>0&&product.isActive)restocked.push({...product,notificationOrigin:payload.args[7]})
          return{success:true,previousStock:currentStock,stockQuantity,restocked}
        })
        break
      }
      case 'reserveOrder': {
        result=this.ctx.storage.transactionSync(()=>{
          const now=Date.now()
          const restocked=this.releaseExpiredReservations(now)
          const order=payload.args[1]
          const expiresAt=Number(order?.stockReservationExpiresAt)
          if(!order||!Array.isArray(order.items)||!Number.isSafeInteger(expiresAt)||expiresAt<=now)return{success:false,reason:'invalid',restocked}
          const quantities=new Map<string,number>()
          for(const item of order.items){
            const productId=String(item?.productId||'')
            const quantity=Number(item?.quantity)
            if(!productId||!Number.isSafeInteger(quantity)||quantity<1)return{success:false,reason:'invalid',restocked}
            quantities.set(productId,(quantities.get(productId)||0)+quantity)
          }
          const products=this.loadDocuments('products')
          for(const [productId,quantity] of quantities){
            const product=products.find((entry:any)=>entry._id===productId)
            if(!product||!product.isActive||!Number.isSafeInteger(Number(product.stockQuantity))||Number(product.stockQuantity)<quantity)return{success:false,reason:'unavailable',restocked}
          }
          const customerResult=this.upsertCustomerFromOrder(order)
          if(!customerResult.success)return{success:false,reason:'invalid-customer',restocked}
          const sequenceRows=this.ctx.storage.sql.exec('SELECT next_value FROM order_number_counters WHERE name = ?','customer-facing').toArray()
          const sequence=Number(sequenceRows[0]?.next_value)
          if(!Number.isSafeInteger(sequence)||sequence<1||!Number.isSafeInteger(sequence+1))throw new Error('Customer-facing order number counter is invalid.')
          this.ctx.storage.sql.exec('UPDATE order_number_counters SET next_value = ? WHERE name = ?',sequence+1,'customer-facing')
          const nowIso=new Date(now).toISOString()
          for(const [productId,quantity] of quantities){
            const product=products.find((entry:any)=>entry._id===productId)
            product.stockQuantity=Number(product.stockQuantity)-quantity
            product.updatedAt=nowIso
            this.saveDocument('products',product)
            this.recordInventoryMovement({productId:product._id,productName:product.name,sku:product.sku,movementType:'Order Reservation',quantityChanged:-quantity,previousStock:Number(product.stockQuantity)+quantity,updatedStock:Number(product.stockQuantity),referenceOrderId:order.orderNumber,reason:'Stock reserved for order payment',createdAt:nowIso})
          }
          const savedOrder={...order,_id:order._id||crypto.randomUUID(),displayOrderNumber:formatSequentialOrderNumber(sequence),customerId:customerResult.customer._id,stockReserved:true,stockReservationExpiresAt:expiresAt}
          this.saveDocument('orders',savedOrder)
          this.refreshCustomerMetrics(String(customerResult.customer._id))
          return{success:true,order:savedOrder,restocked}
        })
        break
      }
      case 'releaseReservation': {
        result=this.ctx.storage.transactionSync(()=>{
          const now=Date.now()
          const restocked=this.releaseExpiredReservations(now)
          const order=this.loadDocuments('orders').find((entry:any)=>matches(entry,payload.args[1]||{}))
          const token=String(payload.args[2]||'')
          const reason=['payment_failed','checkout_abandoned'].includes(String(payload.args[3]))?String(payload.args[3]):'cancelled'
          if(!order)return{success:false,reason:'not-found',restocked}
          if(!token||order.reservationToken!==token)return{success:false,reason:'unauthorized',restocked}
          if(order.paymentStatus==='Paid'||!order.stockReserved)return{success:true,alreadyReleased:true,restocked}
          restocked.push(...this.releaseOrderStock(order,reason,now))
          if(order.customerId)this.refreshCustomerMetrics(String(order.customerId))
          return{success:true,alreadyReleased:false,restocked}
        })
        break
      }
      case 'completeReservedPayment': {
        result=this.ctx.storage.transactionSync(()=>{
          const now=Date.now()
          const restocked=this.releaseExpiredReservations(now)
          const order=this.loadDocuments('orders').find((entry:any)=>matches(entry,payload.args[1]||{}))
          if(!order)return{success:false,reason:'not-found',restocked}
          if(order.paymentStatus==='Paid')return{success:true,order,restocked}
          if(!order.stockReserved)return{success:false,reason:'reservation-released',restocked}
          const updates=payload.args[2]||{}
          const completed={...order,...updates,paymentStatus:'Paid',orderStatus:'Confirmed',stockReserved:false,stockReservationCommitted:true,stockReservationExpiresAt:null,updatedAt:new Date(now).toISOString()}
          this.saveDocument('orders',completed)
          const products=this.loadDocuments('products')
          for(const item of completed.items||[]){
            const currentStock=Number(products.find((product:any)=>product._id===item.productId)?.stockQuantity||0)
            this.recordInventoryMovement({productId:item.productId,productName:item.name,sku:item.sku,movementType:'Reservation Confirmation',quantityChanged:0,reservedQuantity:Number(item.quantity||0),previousStock:currentStock,updatedStock:currentStock,referenceOrderId:completed.orderNumber||completed._id,reason:'Reserved stock confirmed after successful payment',createdAt:new Date(now).toISOString()})
          }
          if(completed.customerId)this.refreshCustomerMetrics(String(completed.customerId))
          return{success:true,order:completed,restocked}
        })
        break
      }
      case 'updateOrder': {
        result=this.ctx.storage.transactionSync(()=>{
          const now=Date.now()
          const restocked=this.releaseExpiredReservations(now)
          const order=this.loadDocuments('orders').find((entry:any)=>matches(entry,payload.args[1]||{}))
          if(!order)return{success:false,reason:'not-found',restocked}
          if(payload.args[2]?.orderStatus==='Cancelled'&&order.stockReserved)restocked.push(...this.releaseOrderStock(order,'cancelled',now))
          const updated={...order,...(payload.args[2]||{}),updatedAt:new Date(now).toISOString()}
          this.saveDocument('orders',updated)
          if(updated.customerId)this.refreshCustomerMetrics(String(updated.customerId))
          if(payload.args[2]?.orderStatus==='Cancelled'&&payload.args[3])this.saveDocument('adminSecurityAudit',{_id:crypto.randomUUID(),adminId:String(payload.args[3]),event:'order_cancelled',targetId:String(order.orderNumber||order._id),createdAt:new Date(now).toISOString()})
          return{success:true,order:updated,restocked}
        })
        break
      }
      case 'deleteOne': {
        const filter=payload.args[1]||{}
        const document=documents.find((item:any)=>matches(item,filter))
        if (document) this.ctx.storage.sql.exec('DELETE FROM documents WHERE collection = ? AND id = ?',collectionName,String(document._id))
        result={acknowledged:true,deletedCount:document?1:0}
        break
      }
      case 'aggregate': result=documents; break
      case 'count': result=documents.filter((document:any)=>matches(document,query)).length; break
      default: throw new Error('Unsupported database operation')
    }
    if(payload.operation==='reserveOrder'&&result?.success){
      const currentAlarm=await this.ctx.storage.getAlarm()
      if(currentAlarm===null||result.order.stockReservationExpiresAt<currentAlarm)await this.ctx.storage.setAlarm(result.order.stockReservationExpiresAt)
    }
    return Response.json(result)
  }
}

async function db(env:Env, operation:string, args:any[]): Promise<any> {
  const id = env.AppDatabase.idFromName('nila_collectionz_primary')
  const stub = env.AppDatabase.get(id)
  const response = await stub.fetch('https://database.internal', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({operation,args}) })
  if (!response.ok) throw new Error(await response.text())
  return response.json()
}

const storeSupportSettings=(settings:any={}):PolicySupportSettings=>{
  const source=settings&&typeof settings==='object'?settings:{}
  const support={} as PolicySupportSettings
  for(const key of Object.keys(DEFAULT_POLICY_SUPPORT) as (keyof PolicySupportSettings)[]){
    const value=Object.prototype.hasOwnProperty.call(source,key)?String(source[key]??''):''
    support[key]=value.trim()?value:DEFAULT_POLICY_SUPPORT[key]
  }
  return support
}
const policySnapshot=(policy:typeof POLICY_DEFINITIONS[number])=>({id:policy.id,title:policy.title,version:POLICY_VERSION,effectiveDate:POLICY_EFFECTIVE_DATE})

const ok = (c:any, data:any, status=200) => c.json(data,status)
const error = (c:any, message:string, status=400) => c.json({error:message},status)

const indiaDate=(date:Date)=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);const part=(type:string)=>parts.find(entry=>entry.type===type)?.value||'';return`${part('year')}-${part('month')}-${part('day')}`}
const shiftDate=(date:string,days:number)=>new Date(Date.parse(`${date}T00:00:00Z`)+days*86400000).toISOString().slice(0,10)
const dateRangeFromQuery=(query:Record<string,string|undefined>)=>{
  const today=indiaDate(new Date())
  const thisMonth=today.slice(0,7)
  const lastMonth=new Date(Date.parse(`${thisMonth}-01T00:00:00Z`)-86400000).toISOString().slice(0,7)
  let from=shiftDate(today,-29)
  let to=today
  switch(query.range){
    case 'today':from=today;break
    case 'yesterday':from=shiftDate(today,-1);to=from;break
    case '7days':from=shiftDate(today,-6);break
    case '30days':from=shiftDate(today,-29);break
    case 'thisMonth':from=`${thisMonth}-01`;break
    case 'lastMonth':from=`${lastMonth}-01`;to=shiftDate(`${thisMonth}-01`,-1);break
    case 'thisYear':from=`${today.slice(0,4)}-01-01`;break
    case 'custom':if(/^\d{4}-\d{2}-\d{2}$/.test(query.from||'')&&/^\d{4}-\d{2}-\d{2}$/.test(query.to||'')){from=query.from!;to=query.to!}break
  }
  return{from,to,fromTime:Date.parse(`${from}T00:00:00+05:30`),toTime:Date.parse(`${shiftDate(to,1)}T00:00:00+05:30`)-1}
}

type ShippingRateError={error:string;status:number}
type ShippingQuotePayload={pinCode:string;state:IndianState;deliveryPartner:ShippingPartner;totalSarees:number;totalWeightGrams:number;billedWeightKg:number;ratePerKgPaise:number;shippingChargePaise:number;shippingFee:number;subtotalPaise:number;discountPaise:number;totalPaise:number;pricingMethod:'per-kg';quoteVersion:string}
type ShippingQuoteResult={quote:ShippingQuotePayload;snapshot:Record<string,unknown>}|ShippingRateError

const DEFAULT_WEIGHT_RATES:Record<ShippingPartner,number>={'ST Courier':4000,'India Post':6000}

const getShippingRates=async(env:Env):Promise<Record<ShippingPartner,number>>=>{
 let stored:any=await db(env,'findOne',['shippingCourierRates',{_id:'primary'}])
 if(stored&&stored.rateUnit!=='per-kg')stored=await db(env,'migrateShippingRates',['shippingCourierRates',DEFAULT_WEIGHT_RATES])
 if(!stored)return{...DEFAULT_WEIGHT_RATES}
 if(stored.rateUnit!=='per-kg')throw new Error('Stored shipping rates use an unsupported unit')
 const saved=stored.ratesPerKgPaise
 if(!saved||typeof saved!=='object'||Array.isArray(saved))throw new Error('Stored shipping rates are invalid')
 for(const partner of ['ST Courier','India Post'] as const){
  if(!Number.isSafeInteger(saved[partner])||saved[partner]<0)throw new Error(`Stored ${partner} rate per kilogram is invalid`)
 }
 return{
  'ST Courier':saved['ST Courier'],
  'India Post':saved['India Post']
 }
}

type ShippingChargeCalculation={state:IndianState;deliveryPartner:ShippingPartner;totalWeightGrams:number;billedWeightKg:number;ratePerKgPaise:number;shippingChargePaise:number}
const calculateShippingCharge=async(env:Env,partner:ShippingPartner,totalWeightGrams:number,state:unknown):Promise<ShippingChargeCalculation|ShippingRateError>=>{
 if(!isIndianState(state))return{error:'Select a valid Indian state or union territory',status:400}
 if(!isShippingPartnerAvailableInState(partner,state))return{error:`${partner} is unavailable in ${state}`,status:400}
 if(!isPositiveInteger(totalWeightGrams))return{error:'Product shipping weight is missing or invalid',status:422}
 const rates=await getShippingRates(env)
 const ratePerKgPaise=rates[partner]
 const weightCharge=calculateWeightShippingCharge(totalWeightGrams,ratePerKgPaise)
 if(!weightCharge)return{error:'Calculated shipping charge is invalid',status:503}
 return{state,deliveryPartner:partner,totalWeightGrams,...weightCharge,ratePerKgPaise,shippingChargePaise:weightCharge.shippingChargePaise}
}

const shippingQuoteVersion=async(value:unknown)=>{
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))
 return Array.from(new Uint8Array(digest)).map(byte=>byte.toString(16).padStart(2,'0')).join('')
}
const quoteCartShipping=async(env:Env,pinCode:string,state:unknown,partner:ShippingPartner,items:unknown):Promise<ShippingQuoteResult>=>{
 if(!isPinCode(pinCode))return{error:'Enter a valid six-digit PIN code',status:400}
 if(!isIndianState(state))return{error:'Select a valid Indian state or union territory',status:400}
 if(!Array.isArray(items)||!items.length||items.length>100)return{error:'Cart items are required',status:400}
 const products=[]
 let totalSarees=0
 let subtotalPaise=0
 let discountPaise=0
 for(const line of items){
  const productId=String((line as any)?.productId||'')
  const quantity=Number((line as any)?.quantity)
  if(!productId||!isPositiveInteger(quantity)||quantity>99)return{error:'Cart contains an invalid item or quantity',status:400}
  const product=await db(env,'findOne',['products',{_id:productId,isActive:true}])
  if(!product)return{error:'One or more products are unavailable',status:409}
  const weightGrams=Number(product.weightGrams)
  if(!isPositiveInteger(weightGrams))return{error:`Shipping weight is not configured for ${String(product.name||'a product')}`,status:422}
  const unitPricePaise=Math.round(Number(product.price)*100)
  const originalPricePaise=Math.round(Number(product.originalPrice??product.price)*100)
  if(!isNonNegativeInteger(unitPricePaise)||!isNonNegativeInteger(originalPricePaise))return{error:'Product pricing is invalid',status:503}
  totalSarees+=quantity
  if(!Number.isSafeInteger(totalSarees))return{error:'The combined saree quantity is invalid',status:422}
  subtotalPaise+=unitPricePaise*quantity
  discountPaise+=Math.max(0,originalPricePaise-unitPricePaise)*quantity
  products.push({productId,quantity,weightGrams,updatedAt:String(product.updatedAt||'')})
 }
 const totalWeightGrams=calculateTotalWeightGrams(products)
 if(!totalWeightGrams)return{error:'Calculated shipment weight is invalid',status:422}
 const calculation=await calculateShippingCharge(env,partner,totalWeightGrams,state)
 if('error' in calculation)return calculation
 const {shippingChargePaise,billedWeightKg,ratePerKgPaise}=calculation
 const totalPaise=subtotalPaise+shippingChargePaise
 if(!isNonNegativeInteger(totalPaise))return{error:'Calculated order total is invalid',status:503}
 const quoteVersion=await shippingQuoteVersion({pinCode,state,deliveryPartner:partner,totalSarees,totalWeightGrams,billedWeightKg,ratePerKgPaise,products,shippingChargePaise,totalPaise})
 const snapshot={pinCode,state,deliveryPartner:partner,totalSarees,totalWeightGrams,billedWeightKg,ratePerKgPaise,shippingChargePaise,shippingFee:shippingChargePaise/100,totalPaise,pricingMethod:'per-kg',quoteVersion,calculatedAt:new Date().toISOString()}
 return{quote:{pinCode,state,deliveryPartner:partner,totalSarees,totalWeightGrams,billedWeightKg,ratePerKgPaise,shippingChargePaise,shippingFee:shippingChargePaise/100,subtotalPaise,discountPaise,totalPaise,pricingMethod:'per-kg',quoteVersion},snapshot}
}

const isOrderShippingSnapshotValid=(order:any):boolean=>{
 const snapshot=order?.shippingSnapshot
 if(!snapshot||typeof snapshot!=='object'||snapshot.state===undefined)return true
 const state=snapshot.state
 const partner=snapshot.deliveryPartner
 const quantity=snapshot.totalSarees
 const charge=snapshot.shippingChargePaise
 const orderQuantity=Array.isArray(order.items)?order.items.reduce((sum:number,item:any)=>sum+Number(item?.quantity),0):NaN
 const subtotalPaise=Math.round(Number(order.subtotal)*100)
 const shippingFeePaise=Math.round(Number(order.shippingFee)*100)
 const totalPaise=Math.round(Number(order.total)*100)
 const commonValid=isIndianState(state)&&state===order.customer?.state&&isShippingPartner(partner)&&partner===order.deliveryPartner&&isShippingPartnerAvailableInState(partner,state)&&Number.isSafeInteger(quantity)&&quantity>0&&Number.isSafeInteger(orderQuantity)&&orderQuantity===quantity&&Number.isSafeInteger(charge)&&Number.isSafeInteger(shippingFeePaise)&&shippingFeePaise===charge&&Number.isSafeInteger(subtotalPaise)&&Number.isSafeInteger(totalPaise)&&snapshot.totalPaise===totalPaise&&totalPaise===subtotalPaise+charge
 if(!commonValid)return false
 if(snapshot.pricingMethod==='per-kg'){
  const totalWeightGrams=snapshot.totalWeightGrams
  const billedWeightKg=snapshot.billedWeightKg
  const ratePerKgPaise=snapshot.ratePerKgPaise
  const expectedCharge=calculateWeightShippingCharge(totalWeightGrams,ratePerKgPaise)
  return Boolean(expectedCharge&&expectedCharge.billedWeightKg===billedWeightKg&&expectedCharge.shippingChargePaise===charge)
 }
 const rate=snapshot.ratePerSareePaise
 return Number.isSafeInteger(rate)&&rate>=0&&charge===quantity*rate
}

async function sendRestockNotifications(env:Env,product:any,origin?:string){
  if(!env.RESEND_API_KEY)return
  let subscribers:any[]
  try{subscribers=await db(env,'find',['stockNotifications',{productId:product._id,active:true,notifiedAt:null}])}
  catch(error){console.error('Unable to load back-in-stock subscribers',error);return}
  const from=env.NOTIFICATION_FROM_EMAIL||'Nila Collectionz <no-reply@example.com>'
  const link=origin?`<p><a href="${new URL(`/products/${encodeURIComponent(product.slug)}`,origin)}">View saree</a></p>`:''
  for(const subscriber of subscribers){
    try{
      const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'content-type':'application/json'},body:JSON.stringify({from,to:[subscriber.email],subject:`${product.name} is back in stock`,html:`<p>${product.name} is back in stock at Nila Collectionz.</p>${link}`})})
      if(response.ok)await db(env,'updateOne',['stockNotifications',{_id:subscriber._id,active:true},{$set:{notifiedAt:new Date().toISOString()}}])
      else console.error('Back-in-stock email delivery failed',await response.text())
    }catch(error){console.error('Back-in-stock email delivery failed',error)}
  }
}

const publicProduct=(product:any)=>{
 if(!product)return product
 const publicRecord={...product}
 delete publicRecord.weightGrams
 return{...publicRecord,stockQuantity:Number(product.stockQuantity||0)>0?99:0}
}

app.onError((err, c) => {
  console.error(err)
  return error(c,'Internal server error',500)
})

app.use('*',requireCloudflareAccess)

const publicSeoProduct=(product:any):SeoProduct=>{
 const weightGrams=Number(product.weightGrams)
 return{
 _id:String(product._id||''),
 name:String(product.name||''),
 slug:String(product.slug||''),
 isActive:product.isActive===true,
 ...(product.sku?{sku:String(product.sku)}:{}),
 ...(Number.isSafeInteger(weightGrams)&&weightGrams>0?{weightGrams}:{}),
 ...(product.description?{description:String(product.description)}:{}),
 price:Number(product.price),
 stockQuantity:Number(product.stockQuantity||0),
 ...(Number.isFinite(Number(product.originalPrice))?{originalPrice:Number(product.originalPrice)}:{}),
 ...(product.category?{category:String(product.category)}:{}),
 ...(product.color?{color:String(product.color)}:{}),
 ...(product.fabricDetails?{fabricDetails:String(product.fabricDetails)}:{}),
 ...(product.condition?{condition:String(product.condition)}:{}),
 ...(product.createdAt?{createdAt:String(product.createdAt)}:{}),
 ...(product.updatedAt?{updatedAt:String(product.updatedAt)}:{}),
 images:Array.isArray(product.images)?product.images.map((image:any)=>({
  ...(typeof image?.url==='string'?{url:image.url}:{}),
  ...(typeof image?.key==='string'?{key:image.key}:{}),
  ...(typeof image?.alt==='string'?{alt:image.alt}:{}),
  ...(image?.isMain===true?{isMain:true}:{}),
  ...(Number.isFinite(Number(image?.position))?{position:Number(image.position)}:{}),
 })):[],
 }
}

const safeDecodeURIComponent=(value:string):string|null=>{
 try{return decodeURIComponent(value)}catch{return null}
}

const publicHtmlResponse=async(c:any)=>{
 const url=new URL(c.req.url)
 const slugPath=url.pathname.startsWith('/products/')?url.pathname.slice('/products/'.length):''
 const needsProducts=url.pathname==='/'||url.pathname==='/collections'
 const decodedSlug=safeDecodeURIComponent(slugPath)
 const [products,settings]=await Promise.all([
  slugPath
   ? decodedSlug!==null?db(c.env,'findOne',['products',{slug:decodedSlug,isActive:true}]).then(product=>product?[publicSeoProduct(product)]:[]):Promise.resolve([])
   : needsProducts?loadActiveSeoProductsForEnv(c.env):Promise.resolve([] as SeoProduct[]),
  db(c.env,'findOne',['storeSettings',{key:'primary'}]),
 ])
 const page=createPublicSeoPage(url,products,storeSupportSettings(settings))
 if(!page)return c.env.ASSETS.fetch(c.req.raw)
 const template=await c.env.ASSETS.fetch(new Request(`${url.origin}/`,{method:'GET'}))
 if(!template.ok)return template
 const body=renderSeoDocument(await template.text(),page.page)
 const headers=new Headers(template.headers)
 headers.set('Content-Type','text/html; charset=utf-8')
 headers.set('Cache-Control',page.status===200?'public, max-age=0, s-maxage=300, stale-while-revalidate=60':'public, max-age=0, s-maxage=60')
 headers.set('X-Robots-Tag',page.page.robots)
 headers.delete('Content-Length')
 headers.delete('Content-Encoding')
 headers.delete('ETag')
 headers.delete('Last-Modified')
 headers.delete('Content-MD5')
 return new Response(body,{status:page.status,headers})
}

const loadActiveSeoProductsForEnv=async(env:Env):Promise<SeoProduct[]>=>(
 (await db(env,'find',['products',{isActive:true},{sort:{createdAt:-1}}])).map(publicSeoProduct)
)

const canonicalizePublicUrl=async(c:any,next:any)=>{
 const url=new URL(c.req.url)
 const path=url.pathname
 const canonicalPath=path.length>1?path.replace(/\/+$/,''):path
 const contentPath=canonicalPath==='/'||[
  '/collections','/about','/contact','/privacy-policy','/terms-and-conditions',
  '/refund-and-cancellation-policy','/shipping-and-delivery-policy',
 ].includes(canonicalPath)||/^\/products\/[^/]+$/.test(canonicalPath)||[
  '/sitemap.xml','/robots.txt','/google-merchant-feed.xml',
 ].includes(canonicalPath)
 if(!contentPath){await next();return}
 if(url.hostname==='www.nilacollectionz.in'){
  url.hostname='nilacollectionz.in'
  url.protocol='https:'
  return c.redirect(url.toString(),301)
 }
 if(url.protocol==='http:'&&url.hostname==='nilacollectionz.in'){
  url.protocol='https:'
  return c.redirect(url.toString(),301)
 }
 if(path!==canonicalPath){
  url.pathname=canonicalPath
  return c.redirect(url.toString(),301)
 }
 await next()
}
app.use('*',canonicalizePublicUrl)

app.get('/',publicHtmlResponse)
app.get('/collections',publicHtmlResponse)
app.get('/products/:slug',publicHtmlResponse)
app.get('/about',publicHtmlResponse)
app.get('/contact',publicHtmlResponse)
app.get('/privacy-policy',publicHtmlResponse)
app.get('/terms-and-conditions',publicHtmlResponse)
app.get('/refund-and-cancellation-policy',publicHtmlResponse)
app.get('/shipping-and-delivery-policy',publicHtmlResponse)

const staticSitemapEntries=(products:SeoProduct[]):SitemapEntry[]=>{
 const activeProducts=products.filter(product=>product.isActive!==false)
 const latestModified=(items:SeoProduct[])=>items.map(sitemapLastModified).filter((value):value is string=>Boolean(value)).sort().pop()
 const paths=[
  '/',
  '/collections',
  ...sitemapCategoryPaths(products),
  '/about',
  '/contact',
  '/privacy-policy',
  '/terms-and-conditions',
  '/refund-and-cancellation-policy',
  '/shipping-and-delivery-policy',
 ]
 return paths.map(path=>{
  let lastModified:string|undefined
  if(path==='/'||path==='/collections')lastModified=latestModified(activeProducts)
  else if(path.startsWith('/collections?category=')){
   const category=new URL(path,SEO_ORIGIN).searchParams.get('category')
   lastModified=latestModified(activeProducts.filter(product=>getSeoProductCategory(product)===category))
  }else if(POLICY_DEFINITIONS.some(policy=>path===`/${policy.id}`)){
   lastModified=`${POLICY_EFFECTIVE_DATE}T00:00:00.000Z`
  }
  return{url:`${SEO_ORIGIN}${path}`,...(lastModified?{lastModified}:{})}
 })
}
app.get('/sitemap.xml',async c=>{
 const products=await loadActiveSeoProductsForEnv(c.env)
 const staticEntries=staticSitemapEntries(products)
 const productEntries=productSitemapEntries(products)
 const headers={'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=0, s-maxage=300, stale-while-revalidate=60'}
 if(staticEntries.length+productEntries.length<=50000)return new Response(renderSitemap([...staticEntries,...productEntries]),{headers})
 const chunks=Math.ceil(productEntries.length/45000)
 const urls=[`${SEO_ORIGIN}/sitemap-static.xml`,...Array.from({length:chunks},(_,index)=>`${SEO_ORIGIN}/sitemap-products-${index+1}.xml`)]
 return new Response(renderSitemapIndex(urls),{headers})
})
app.get('/sitemap-static.xml',async c=>{
 const products=await loadActiveSeoProductsForEnv(c.env)
 return new Response(renderSitemap(staticSitemapEntries(products)),{
  headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=0, s-maxage=300, stale-while-revalidate=60'},
 })
})
app.get('/sitemap-products-*',async c=>{
 const match=new URL(c.req.url).pathname.match(/^\/sitemap-products-(\d+)\.xml$/)
 const part=match?Number(match[1]):0
 if(!Number.isSafeInteger(part)||part<1)return error(c,'Sitemap part not found',404)
 const products=await loadActiveSeoProductsForEnv(c.env)
 const entries=productSitemapEntries(products)
 const start=(part-1)*45000
 if(start>=entries.length)return error(c,'Sitemap part not found',404)
 return new Response(renderSitemap(entries.slice(start,start+45000)),{
  headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=0, s-maxage=300, stale-while-revalidate=60'},
 })
})
app.get('/robots.txt',()=>new Response([
 'User-agent: *',
 'Allow: /',
 'Disallow: /admin',
 'Disallow: /api/admin/',
 'Disallow: /api/checkout/',
 'Disallow: /api/orders/',
 'Disallow: /api/payments/',
 'Disallow: /api/notifications/',
 'Allow: /api/images/',
 'Disallow: /cart',
 'Disallow: /checkout',
 'Disallow: /order-confirmation/',
 'Disallow: /collections?search=',
 `Sitemap: ${SEO_ORIGIN}/sitemap.xml`,
 '',
 ].join('\n'),{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'public, max-age=3600'}}))
app.get('/google-merchant-feed.xml',async c=>{
 const products=await loadActiveSeoProductsForEnv(c.env)
 return new Response(renderMerchantFeed(products),{
  headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=0, s-maxage=300, stale-while-revalidate=60','X-Robots-Tag':'noindex,nofollow'},
 })
})

app.get('/api/products', async c => {
  const {search,active,featured}=c.req.query()
  const query:any={isActive:active==='false'?false:true}
  if (featured==='true') query.isFeatured=true
  if (search) query.$or=[{name:{$regex:search,$options:'i'}},{sku:{$regex:search,$options:'i'}}]
  const products=await db(c.env,'find',['products',query,{sort:{createdAt:-1}}])
  return ok(c,products.map(publicProduct))
})
app.get('/api/products/:slug', async c => {
  const product=await db(c.env,'findOne',['products',{slug:c.req.param('slug'),isActive:true}])
  return product?ok(c,publicProduct(product)):error(c,'Product not found',404)
})
app.post('/api/notifications/subscribe',async c=>{
 const body=await c.req.json<any>().catch(()=>null)
 const productId=String(body?.productId||'').trim()
 const email=String(body?.email||'').trim().toLowerCase()
 if(!productId||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return error(c,'A valid product and email address are required')
 const product=await db(c.env,'findOne',['products',{_id:productId}])
 if(!product||!product.isActive)return error(c,'Product not found',404)
 if(Number(product.stockQuantity||0)>0)return error(c,'This saree is already available',409)
 const existing=await db(c.env,'findOne',['stockNotifications',{productId,email,active:true}])
 if(existing)return ok(c,{success:true,alreadySubscribed:true,emailConfigured:Boolean(c.env.RESEND_API_KEY)})
 await db(c.env,'insertOne',['stockNotifications',{productId,email,active:true,createdAt:new Date().toISOString(),notifiedAt:null}])
 return ok(c,{success:true,alreadySubscribed:false,emailConfigured:Boolean(c.env.RESEND_API_KEY)})
})
app.post('/api/notifications/unsubscribe',async c=>{
 const body=await c.req.json<any>().catch(()=>null)
 const productId=String(body?.productId||'').trim()
 const email=String(body?.email||'').trim().toLowerCase()
 if(!productId||!email)return error(c,'Product and email are required')
 await db(c.env,'updateOne',['stockNotifications',{productId,email,active:true},{$set:{active:false,unsubscribedAt:new Date().toISOString()}}])
 return ok(c,{success:true})
})
app.post('/api/contact', async c => {
  const body=await c.req.json<any>()
  if (!body.name||!body.message||(!body.email&&!body.phone)) return error(c,'Name, message and contact details are required')
  await db(c.env,'insertOne',['contactMessages',{name:String(body.name).trim(),email:String(body.email||''),phone:String(body.phone||''),message:String(body.message).trim(),status:'New',createdAt:new Date().toISOString()}])
  return ok(c,{success:true})
})

const orderTokenMatches=(expected:string,supplied:string)=>{
  if(!expected||expected.length!==supplied.length)return false
  let difference=0
  for(let index=0;index<expected.length;index++)difference|=expected.charCodeAt(index)^supplied.charCodeAt(index)
  return difference===0
}
const ADMIN_SESSION_COOKIE='__Host-nila_admin_session'
const AUTH_COOKIE_OPTIONS={httpOnly:true,secure:true,sameSite:'Lax' as const,path:'/'}
const clearAdminCookies=(c:any)=>{
  deleteCookie(c,ADMIN_SESSION_COOKIE,{...AUTH_COOKIE_OPTIONS})
  deleteCookie(c,'__Host-nila_admin_identity',{...AUTH_COOKIE_OPTIONS})
  deleteCookie(c,'__Host-nila_google_oauth',{...AUTH_COOKIE_OPTIONS})
  deleteCookie(c,'nila_admin',{path:'/'})
}
const authenticatedAdmin = async (c:any)=>{
  const jwtSecret=configuredAdminSessionSecret(c.env)
  if(!jwtSecret)return null
  const claims=await verifyAdminSessionJwt(jwtSecret,getCookie(c,ADMIN_SESSION_COOKIE))
  if(!claims)return null
  const session=await db(c.env,'findOne',['adminSessions',{_id:claims.jti}])
  if(!session||session.adminUserId!==claims.sub||Number(session.expiresAt)<=Date.now())return null
  const storedUser=await db(c.env,'findOne',['adminUsers',{_id:claims.sub,isActive:true}])
  if(!storedUser||Number(storedUser.sessionVersion||0)!==Number(session.sessionVersion||0))return null
  return {user:storedUser as AdminUserRecord,session:session as AdminSessionRecord}
}
const isAllowedAdminRequest=(c:any)=>isCanonicalAdminOrigin(new URL(c.req.url).origin)
const requireAdmin = async (c:any,next:any) => {
  if(!isAllowedAdminRequest(c))return error(c,'Forbidden',403)
  if(['/api/admin/login','/api/admin/logout'].includes(c.req.path)){await next();return}
  if(!configuredAdminSessionSecret(c.env))return error(c,'Admin authentication is not configured',503)
  const authentication=await authenticatedAdmin(c)
  if(!authentication) return error(c,'Unauthorized',401)
  const {user,session}=authentication
  c.set('adminUser',user)
  c.set('adminSession',session)
  await next()
}

app.use('/api/admin',requireAdmin)
app.use('/api/admin/*',requireAdmin)
async function bcryptVerify(password:string,hash:string){const { compare }=await import('bcryptjs');return compare(password,hash)}
async function bootstrapAdminFromEnvironment(env:Env,username:string,password:string){
  const configuredUsername=String(env.ADMIN_USERNAME||'').trim().toLowerCase()
  const configuredPassword=env.ADMIN_PASSWORD||''
  const passwordBytes=new TextEncoder().encode(configuredPassword).length
  const commonPasswords=new Set(['password123!','password123','admin12345678','qwerty123456','letmein123456','welcome12345'])
  if(username!==configuredUsername||password!==configuredPassword||!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(configuredUsername)||passwordBytes<12||passwordBytes>72||commonPasswords.has(configuredPassword.toLowerCase()))return
  if(await db(env,'findOne',['adminUsers',{}]))return
  const {hash}=await import('bcryptjs')
  const now=new Date().toISOString()
  const user={_id:crypto.randomUUID(),username:configuredUsername,role:'Administrator',passwordHash:await hash(configuredPassword,12),sessionVersion:0,isActive:true,createdAt:now,updatedAt:now}
  await db(env,'createInitialAdmin',['adminUsers',user])
}
app.post('/api/admin/setup',async c=>error(c,'Admin setup is disabled',410))
app.post('/api/admin/login',async c=>{
  const jwtSecret=configuredAdminSessionSecret(c.env)
  if(!jwtSecret)return error(c,'Admin authentication is not configured',503)
  const body=await c.req.json<any>().catch(()=>null)
  const username=String(body?.username||body?.email||'').trim().toLowerCase()
  if(!username||typeof body?.password!=='string'||!body.password)return error(c,'Username and password are required')
  let user=await db(c.env,'findOne',['adminUsers',{email:username,isActive:true}])||await db(c.env,'findOne',['adminUsers',{username,isActive:true}])
  if(!user){
    await bootstrapAdminFromEnvironment(c.env,username,body.password)
    user=await db(c.env,'findOne',['adminUsers',{email:username,isActive:true}])||await db(c.env,'findOne',['adminUsers',{username,isActive:true}])
  }
  if(!user)return error(c,'Invalid credentials',401)
  if(!await bcryptVerify(body.password,String(user.passwordHash||'')))return error(c,'Invalid credentials',401)
  const now=Math.floor(Date.now()/1000)
  const expiresAt=now+ADMIN_SESSION_LIFETIME_SECONDS
  const claims:AdminSessionClaims={
    iss:ADMIN_SESSION_ISSUER,aud:ADMIN_SESSION_AUDIENCE,sub:user._id,
    role:'Administrator',
    jti:crypto.randomUUID(),iat:now,nbf:now,exp:expiresAt
  }
  const sessionToken=await createAdminSessionJwt(jwtSecret,claims)
  const session={_id:claims.jti,adminUserId:user._id,sessionVersion:Number(user.sessionVersion)||0,createdAt:new Date(now*1000).toISOString(),expiresAt:expiresAt*1000}
  await db(c.env,'insertOne',['adminSessions',session])
  setCookie(c,ADMIN_SESSION_COOKIE,sessionToken,{...AUTH_COOKIE_OPTIONS,maxAge:ADMIN_SESSION_LIFETIME_SECONDS})
  return ok(c,{username:user.username||user.email,role:user.role||'Administrator'})
})
app.post('/api/admin/logout',async c=>{
  const authentication=await authenticatedAdmin(c)
  if(authentication?.session?._id)await db(c.env,'deleteOne',['adminSessions',{_id:authentication.session._id}])
  clearAdminCookies(c)
  c.header('Cache-Control','no-store')
  return ok(c,{success:true})
})
app.get('/api/admin/me',async c=>{const user=c.get('adminUser');return ok(c,{authenticated:true,username:user.username||user.email,role:user.role||'Administrator'})})
app.get('/api/admin/account',async c=>{const user=c.get('adminUser');return ok(c,{username:user.username||user.email,role:user.role||'Administrator'})})
app.get('/admin/unauthorized',c=>{
  if(!isAllowedAdminRequest(c))return c.text('Forbidden',403)
  c.header('Cache-Control','no-store')
  c.header('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'")
  c.header('X-Content-Type-Options','nosniff')
  return c.html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>403 Unauthorized Access</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#faf8f5;color:#2d2925;font-family:Arial,sans-serif}.panel{text-align:center;background:#fff;border:1px solid #e8dfd3;padding:42px 32px;max-width:460px;width:calc(100% - 48px)}.brand{font-family:Georgia,serif;letter-spacing:.18em;color:#745b46;font-size:15px}.code{margin:28px 0 8px;color:#987b5c;font-size:13px;letter-spacing:.16em}.title{margin:0;font:500 27px Georgia,serif}.message{margin:14px 0 0;color:#6b6259;line-height:1.6}</style></head><body><main class="panel"><div class="brand">NILA COLLECTIONZ</div><div class="code">403</div><h1 class="title">Unauthorized Access</h1><p class="message">Cloudflare Access could not verify authorization for this administrator route.</p></main></body></html>`,403)
})
const serveAdminAssets=async(c:any)=>{
  if(!isAllowedAdminRequest(c))return c.text('Forbidden',403)
  return c.env.ASSETS.fetch(c.req.raw)
}
app.all('/admin',serveAdminAssets)
app.all('/admin/*',serveAdminAssets)
app.post('/api/admin/account/password',async c=>{
  const user=c.get('adminUser')
  const body=await c.req.json<any>().catch(()=>null)
  if(!body||typeof body.currentPassword!=='string'||typeof body.newPassword!=='string'||typeof body.confirmPassword!=='string')return error(c,'Complete all password fields')
  const rate=await db(c.env,'consumeRateLimit',['security_rate_limits',`password-change:${user._id}`,Date.now(),15*60*1000,5])
  if(!rate.allowed)return c.json({error:'Too many password change attempts. Try again later.'},429)
  if(body.newPassword.length<12)return error(c,'New password must contain at least 12 characters')
  if(body.newPassword!==body.confirmPassword)return error(c,'New password and confirmation do not match')
  const commonPasswords=new Set(['password123!','password123','admin12345678','qwerty123456','letmein123456','welcome12345'])
  if(commonPasswords.has(body.newPassword.toLowerCase()))return error(c,'Choose a less common password or passphrase')
  const currentHash=String(user.passwordHash||'')
  if(!await bcryptVerify(body.currentPassword,currentHash))return error(c,'Current password is incorrect',400)
  if(await bcryptVerify(body.newPassword,currentHash))return error(c,'New password must be different from the current password')
  const { hash }=await import('bcryptjs')
  const passwordHash=await hash(body.newPassword,12)
  const changed=await db(c.env,'changeAdminPassword',['adminUsers',user._id,currentHash,passwordHash])
  if(!changed.success)return error(c,changed.reason==='changed'?'Password changed in another request. Sign in again.':'Unable to update password',409)
  deleteCookie(c,ADMIN_SESSION_COOKIE,{...AUTH_COOKIE_OPTIONS})
  return ok(c,{success:true,sessionInvalidated:true})
})
app.get('/api/admin/customers',async c=>{
  const migration=await db(c.env,'migrateCustomers',[])
  const query=c.req.query()
  const search=String(query.search||'').trim().toLowerCase()
  const from=query.from&&/^\d{4}-\d{2}-\d{2}$/.test(query.from)?Date.parse(`${query.from}T00:00:00+05:30`):null
  const to=query.to&&/^\d{4}-\d{2}-\d{2}$/.test(query.to)?Date.parse(`${shiftDate(query.to,1)}T00:00:00+05:30`)-1:null
  const all=await db(c.env,'find',['customers',{}])
  const filtered=all.filter((customer:any)=>{
    const matchesSearch=!search||`${customer._id} ${customer.name||''} ${customer.mobileNumber||''} ${customer.email||''}`.toLowerCase().includes(search)
    const created=Date.parse(String(customer.createdAt||customer.firstOrderAt||''))
    const matchesFrom=from===null||created>=from
    const matchesTo=to===null||created<=to
    const matchesType=query.type!=='new'||Number(customer.totalOrders)<=1
    const matchesReturning=query.type!=='returning'||Number(customer.totalOrders)>1
    return matchesSearch&&matchesFrom&&matchesTo&&matchesType&&matchesReturning
  })
  const sortField=['name','totalOrders','totalAmountSpent','latestOrderAt','createdAt'].includes(String(query.sort))?String(query.sort):'latestOrderAt'
  const direction=query.direction==='asc'?1:-1
  filtered.sort((left:any,right:any)=>{const a=left[sortField]??'';const b=right[sortField]??'';return(typeof a==='number'&&typeof b==='number'?a-b:String(a).localeCompare(String(b)))*direction})
  const page=Math.max(1,Number(query.page)||1)
  const pageSize=Math.max(1,Math.min(100,Number(query.pageSize)||20))
  const now=Date.now()
  const returning=all.filter((customer:any)=>Number(customer.totalOrders)>1).length
  const newCustomers=all.filter((customer:any)=>Number(customer.totalOrders)<=1&&now-Date.parse(String(customer.createdAt||customer.firstOrderAt||0))<=30*86400000).length
  return ok(c,{customers:filtered.slice((page-1)*pageSize,page*pageSize),page,pageSize,total:filtered.length,pages:Math.max(1,Math.ceil(filtered.length/pageSize)),summary:{totalCustomers:all.length,newCustomers,returningCustomers:returning,customersWithCompletedOrders:all.filter((customer:any)=>Number(customer.completedOrders)>0).length},migration})
})
app.post('/api/admin/customers/migrate',async c=>ok(c,await db(c.env,'migrateCustomers',[])))
app.get('/api/admin/customers/migration-issues',async c=>{
  const issues=await db(c.env,'find',['customerMigrationIssues',{}])
  const unresolved=issues.filter((issue:any)=>!issue.resolved).sort((left:any,right:any)=>String(right.createdAt||'').localeCompare(String(left.createdAt||'')))
  return ok(c,{issues:unresolved,total:unresolved.length})
})
app.get('/api/admin/customers/:id',async c=>{
  const customer=await db(c.env,'findOne',['customers',{_id:c.req.param('id')}])
  if(!customer)return error(c,'Customer not found',404)
  const orders=await db(c.env,'find',['orders',{customerId:customer._id}])
  orders.sort((left:any,right:any)=>String(right.createdAt||'').localeCompare(String(left.createdAt||'')))
  return ok(c,{customer,orders})
})
app.put('/api/admin/customers/:id',async c=>{
  const body=await c.req.json<any>().catch(()=>null)
  if(!body||typeof body.name!=='string'||typeof body.mobileNumber!=='string'||typeof body.email!=='string')return error(c,'Name, mobile number and email are required')
  const name=body.name.trim()
  const email=normalizeEmail(body.email)
  if(name.length<2||name.length>160)return error(c,'Customer name must contain 2 to 160 characters')
  if(email&&email.length>254||email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return error(c,'Enter a valid email address')
  const normalizedMobile=normalizeIndianMobile(body.mobileNumber)
  if(!normalizedMobile)return error(c,'Enter a valid Indian mobile number')
  const updated=await db(c.env,'updateCustomer',['customers',c.req.param('id'),{name,mobileNumber:normalizedMobile,email},String(c.get('adminUser')?._id||'')])
  if(updated.success)return ok(c,updated.customer)
  if(updated.reason==='not-found')return error(c,'Customer not found',404)
  if(updated.reason==='duplicate-mobile')return error(c,'This mobile number belongs to another customer',409)
  return error(c,'Unable to update customer details')
})
app.get('/api/admin/reports/sales',async c=>{
  const query=c.req.query()
  const range=dateRangeFromQuery(query)
  if(range.fromTime>range.toTime)return error(c,'The report start date must be on or before the end date')
  const [orders,products]=await Promise.all([db(c.env,'find',['orders',{}]),db(c.env,'find',['products',{}])])
  const productsById=new Map(products.map((product:any)=>[String(product._id),product]))
  const selected:any[]=[]
  for(const order of orders){
    const timestamp=Date.parse(String(order.createdAt||''))
    if(!Number.isFinite(timestamp)||timestamp<range.fromTime||timestamp>range.toTime)continue
    if(query.orderStatus&&String(order.orderStatus||'').toLowerCase()!==query.orderStatus.toLowerCase())continue
    if(query.paymentStatus&&String(order.paymentStatus||'').toLowerCase()!==query.paymentStatus.toLowerCase())continue
    if(query.paymentMethod&&String(order.paymentMethod||'').toLowerCase()!==query.paymentMethod.toLowerCase())continue
    if(query.deliveryPartner&&String(order.deliveryPartner||order.courierName||'').toLowerCase()!==query.deliveryPartner.toLowerCase())continue
    const items=Array.isArray(order.items)?order.items:[]
    const productSearch=String(query.product||'').trim().toLowerCase()
    const categoryFilter=String(query.category||'').trim().toLowerCase()
    const matchedItems=items.filter((item:any)=>{
      const current=productsById.get(String(item.productId)) as any
      const name=String(item.name||'')
      const category=String(item.category||current?.category||'')
      return(!productSearch||`${name} ${item.sku||''}`.toLowerCase().includes(productSearch))&&(!categoryFilter||category.toLowerCase()===categoryFilter)
    })
    if((productSearch||categoryFilter)&&!matchedItems.length)continue
    const sourceItems=productSearch||categoryFilter?matchedItems:items
    const lines=sourceItems.map((item:any)=>{
      const quantity=Math.max(0,Number(item.quantity||0))
      const unitPrice=Number(item.unitPrice??(quantity?Number(item.total||0)/quantity:0))
      const net=Number(item.total??unitPrice*quantity)
      const originalUnit=Number(item.originalUnitPrice??unitPrice)
      const gross=originalUnit*quantity
      return{productId:item.productId,name:item.name||'Product',sku:item.sku||'',category:item.category||(productsById.get(String(item.productId)) as any)?.category||'',quantity,unitPrice,net,gross,discount:Math.max(0,gross-net)}
    })
    const lineNet=lines.reduce((sum:number,line:any)=>sum+line.net,0)
    const lineGross=lines.reduce((sum:number,line:any)=>sum+line.gross,0)
    const lineDiscount=lines.reduce((sum:number,line:any)=>sum+line.discount,0)
    const wholeNet=Number(order.subtotal??items.reduce((sum:number,item:any)=>sum+Number(item.total??Number(item.unitPrice||0)*Number(item.quantity||0)),0))
    const hasOriginal=items.some((item:any)=>item.originalUnitPrice!==undefined&&item.originalUnitPrice!==null)
    const discountFallback=Number(order.discountAmount??order.discount??0)
    const netProductSales=lines.length?lineNet:Number(order.subtotal||0)
    const totalDiscount=hasOriginal||productSearch||categoryFilter?lineDiscount:discountFallback
    const grossProductSales=hasOriginal||productSearch||categoryFilter?lineGross:netProductSales+totalDiscount
    const fraction=wholeNet>0?Math.min(1,netProductSales/wholeNet):1
    const shipping=Number(order.shippingFee||0)*fraction
    const orderTotal=Number(order.total??Number(order.subtotal||0)+Number(order.shippingFee||0))
    const refund=Math.max(0,Number(order.refundedAmount??order.refundAmount??0))*fraction
    const paymentStatus=String(order.paymentStatus||'').toLowerCase()
    const orderStatus=String(order.orderStatus||'').toLowerCase()
    const unpaidCancelled=orderStatus==='cancelled'&&!['paid','collected'].includes(paymentStatus)
    const failedOrExpired=['failed','expired'].includes(paymentStatus)
    const booked=orderStatus!=='cancelled'&&!failedOrExpired
    const collected=['paid','collected'].includes(paymentStatus)?Math.max(0,orderTotal-Number(order.refundedAmount??order.refundAmount??0))*fraction:0
    const pending=paymentStatus==='pending'&&!unpaidCancelled?orderTotal*fraction:0
    selected.push({order,lines,orderDate:indiaDate(new Date(timestamp)),netProductSales,grossProductSales,totalDiscount,shipping,orderTotal:orderTotal*fraction,refund,collected,pending,booked,unpaidCancelled,failedOrExpired,paid:['paid','collected'].includes(paymentStatus)&&orderStatus!=='cancelled',lineQuantity:lines.reduce((sum:number,line:any)=>sum+line.quantity,0),wholeNet})
  }
  const bookedOrders=selected.filter(entry=>entry.booked)
  const collectedOrders=selected.filter(entry=>entry.collected>0)
  const summary={
    grossSales:bookedOrders.reduce((sum,entry)=>sum+entry.grossProductSales,0),
    totalDiscounts:bookedOrders.reduce((sum,entry)=>sum+entry.totalDiscount,0),
    netProductSales:bookedOrders.reduce((sum,entry)=>sum+entry.netProductSales,0),
    shippingRevenue:bookedOrders.reduce((sum,entry)=>sum+entry.shipping,0),
    refunds:selected.reduce((sum,entry)=>sum+entry.refund,0),
    totalCollectedRevenue:selected.reduce((sum,entry)=>sum+entry.collected,0),
    bookedOrderValue:bookedOrders.reduce((sum,entry)=>sum+entry.orderTotal,0),
    pendingPayments:selected.reduce((sum,entry)=>sum+entry.pending,0),
    totalOrders:selected.length,
    productsSold:selected.filter(entry=>entry.paid).reduce((sum,entry)=>sum+entry.lineQuantity,0),
    averageOrderValue:collectedOrders.length?selected.reduce((sum,entry)=>sum+entry.collected,0)/collectedOrders.length:0,
    cancelledOrders:selected.filter(entry=>entry.unpaidCancelled||String(entry.order.orderStatus||'').toLowerCase()==='cancelled').length
  }
  const rows:any[]=[]
  for(const entry of selected){
    const order=entry.order
    const lines=entry.lines.length?entry.lines:[{name:'—',sku:'',category:'',quantity:0,net:Number(order.subtotal||0),gross:Number(order.subtotal||0)+Number(order.discountAmount||0),discount:Number(order.discountAmount||0)}]
    lines.forEach((line:any,index:number)=>rows.push({orderId:order.displayOrderNumber||order.orderNumber||order._id,orderDate:entry.orderDate,customerName:order.customer?.name||'Customer',productName:line.name,quantity:line.quantity,originalAmount:line.gross,discount:line.discount,netProductAmount:line.net,shippingCharge:index===0?entry.shipping:0,totalAmount:index===0?entry.orderTotal:0,paymentMethod:order.paymentMethod||'Not recorded',paymentStatus:order.paymentStatus||'Not recorded',orderStatus:order.orderStatus||'Not recorded',deliveryPartner:order.deliveryPartner||order.courierName||'Not recorded'}))
  }
  rows.sort((left,right)=>right.orderDate.localeCompare(left.orderDate)||left.orderId.localeCompare(right.orderId))
  const daily=new Map<string,number>()
  const monthly=new Map<string,number>()
  const bestProducts=new Map<string,{quantity:number;amount:number}>()
  const categories=new Map<string,number>()
  const paymentMethods=new Map<string,number>()
  const statuses=new Map<string,number>()
  for(const entry of selected){
    const status=String(entry.order.orderStatus||'Not recorded')
    statuses.set(status,(statuses.get(status)||0)+1)
    const method=String(entry.order.paymentMethod||'Not recorded')
    paymentMethods.set(method,(paymentMethods.get(method)||0)+entry.collected)
    if(!entry.paid)continue
    const key=entry.orderDate
    const month=key.slice(0,7)
    daily.set(key,(daily.get(key)||0)+entry.netProductSales)
    monthly.set(month,(monthly.get(month)||0)+entry.netProductSales)
    for(const line of entry.lines){
      const product=line.name||'Product'
      const current=bestProducts.get(product)||{quantity:0,amount:0}
      current.quantity+=line.quantity
      current.amount+=line.net
      bestProducts.set(product,current)
      const category=line.category||'Uncategorized'
      categories.set(category,(categories.get(category)||0)+line.net)
    }
  }
  const sortMap=(map:Map<string,number>)=>Array.from(map,([label,value])=>({label,value})).sort((a,b)=>b.value-a.value)
  return ok(c,{range:{from:range.from,to:range.to,timeZone:'Asia/Kolkata'},filters:query,summary,rows,charts:{dailySales:Array.from(daily,([date,value])=>({date,value})).sort((a,b)=>a.date.localeCompare(b.date)),monthlySales:Array.from(monthly,([month,value])=>({month,value})).sort((a,b)=>a.month.localeCompare(b.month)),bestProducts:Array.from(bestProducts,([name,value])=>({name,...value})).sort((a,b)=>b.quantity-a.quantity).slice(0,10),categories:sortMap(categories),paymentMethods:sortMap(paymentMethods),orderStatuses:sortMap(statuses)}})
})
app.get('/api/admin/reports/stock',async c=>{
  await db(c.env,'initializeInventoryLedger',[])
  const query=c.req.query()
  const range=dateRangeFromQuery(query)
  if(range.fromTime>range.toTime)return error(c,'The report start date must be on or before the end date')
  const [products,orders,movements,settings]=await Promise.all([db(c.env,'find',['products',{}]),db(c.env,'find',['orders',{}]),db(c.env,'listInventoryMovements',[{all:true}]),db(c.env,'findOne',['storeSettings',{key:'primary'}])])
  const reserved=new Map<string,number>()
  for(const order of orders)if(order.stockReserved)for(const item of order.items||[])reserved.set(String(item.productId),(reserved.get(String(item.productId))||0)+Number(item.quantity||0))
  const threshold=Math.max(0,Number(settings?.lowStockThreshold??5))
  const search=String(query.search||'').trim().toLowerCase()
  const rows=products.map((product:any)=>{
    const productMovements=movements.filter((movement:any)=>movement.productId===product._id)
    const opening=productMovements.find((movement:any)=>movement.movementType==='Opening Stock')
    const openingBase=Number(opening?.quantityChanged??opening?.updatedStock??Number(product.stockQuantity||0))
    const openingTime=Date.parse(String(opening?.createdAt||product.createdAt||''))
    const subsequentMovements=productMovements.filter((movement:any)=>movement.movementType!=='Opening Stock'&&Date.parse(movement.createdAt)>openingTime)
    const prior=subsequentMovements.filter((movement:any)=>Date.parse(movement.createdAt)<range.fromTime)
    const priorNet=prior.reduce((sum:number,movement:any)=>sum+Number(movement.quantityChanged||0),0)
    const period=subsequentMovements.filter((movement:any)=>Date.parse(movement.createdAt)>=range.fromTime&&Date.parse(movement.createdAt)<=range.toTime)
    const stockAdded=period.filter((movement:any)=>movement.movementType==='Stock Added').reduce((sum:number,movement:any)=>sum+Number(movement.quantityChanged||0),0)
    const stockSold=period.filter((movement:any)=>movement.movementType==='Reservation Confirmation').reduce((sum:number,movement:any)=>sum+Number(movement.reservedQuantity||0),0)
    const stockRestored=period.filter((movement:any)=>['Reservation Release','Order Cancellation'].includes(movement.movementType)).reduce((sum:number,movement:any)=>sum+Number(movement.quantityChanged||0),0)
    const adjustments=period.filter((movement:any)=>['Manual Stock Reduction','Stock Correction'].includes(movement.movementType)).length
    const periodNet=period.reduce((sum:number,movement:any)=>sum+Number(movement.quantityChanged||0),0)
    const currentAvailable=Number(product.stockQuantity||0)
    const currentReserved=reserved.get(String(product._id))||0
    const status=currentAvailable===0?'Out of Stock':currentAvailable<=threshold?'Low Stock':'Available'
    const category=String(product.category||'Uncategorized')
    return{productId:product._id,productName:product.name,sku:product.sku,category,image:product.images?.find((image:any)=>image.isMain)?.url||product.images?.[0]?.url||'',openingStock:Math.max(0,openingBase+priorNet),stockAdded,stockSold,reservedStock:currentReserved,stockRestored,manualAdjustments:adjustments,availableStock:currentAvailable,closingStock:Math.max(0,openingBase+priorNet+periodNet),stockStatus:status,lastUpdated:product.updatedAt||product.createdAt,movements:period}
  }).filter((row:any)=>(!search||`${row.productName||''} ${row.sku||''}`.toLowerCase().includes(search)))
   .filter((row:any)=>row.productId&&(!query.category||row.category.toLowerCase()===String(query.category).toLowerCase()))
   .filter((row:any)=>!query.status||(query.status==='available'?row.availableStock>threshold:query.status==='low'?row.availableStock>0&&row.availableStock<=threshold:row.availableStock===0))
   .filter((row:any)=>!query.movementType||row.movements.some((movement:any)=>movement.movementType===query.movementType))
  rows.sort((left:any,right:any)=>left.productName.localeCompare(right.productName))
  const visibleMovements=movements.filter((movement:any)=>{
    const timestamp=Date.parse(movement.createdAt)
    const product=products.find((entry:any)=>entry._id===movement.productId)
    return timestamp>=range.fromTime&&timestamp<=range.toTime&&(!search||`${movement.productName||''} ${movement.sku||''}`.toLowerCase().includes(search))&&(!query.category||String(product?.category||'Uncategorized').toLowerCase()===String(query.category).toLowerCase())&&(!query.movementType||movement.movementType===query.movementType)
  }).slice(0,200)
  const summary={totalProducts:products.length,totalAvailableStock:products.reduce((sum:number,product:any)=>sum+Number(product.stockQuantity||0),0),reservedStock:Array.from(reserved.values()).reduce((sum,quantity)=>sum+quantity,0),lowStockProducts:products.filter((product:any)=>Number(product.stockQuantity||0)>0&&Number(product.stockQuantity)<=threshold).length,outOfStockProducts:products.filter((product:any)=>Number(product.stockQuantity||0)===0).length,totalStockAdded:movements.filter((movement:any)=>movement.movementType==='Stock Added'&&Date.parse(movement.createdAt)>=range.fromTime&&Date.parse(movement.createdAt)<=range.toTime).reduce((sum:number,movement:any)=>sum+Number(movement.quantityChanged||0),0),totalStockSold:movements.filter((movement:any)=>movement.movementType==='Reservation Confirmation'&&Date.parse(movement.createdAt)>=range.fromTime&&Date.parse(movement.createdAt)<=range.toTime).reduce((sum:number,movement:any)=>sum+Number(movement.reservedQuantity||0),0),totalStockAdjustments:movements.filter((movement:any)=>['Manual Stock Reduction','Stock Correction'].includes(movement.movementType)&&Date.parse(movement.createdAt)>=range.fromTime&&Date.parse(movement.createdAt)<=range.toTime).length}
  return ok(c,{range:{from:range.from,to:range.to,timeZone:'Asia/Kolkata'},threshold,summary,rows,movements:visibleMovements})
})
app.get('/api/admin/dashboard',async c=>{
  const [products,orders,lowStock]=await Promise.all([db(c.env,'find',['products',{}]),db(c.env,'find',['orders',{}]),db(c.env,'find',['products',{stockQuantity:{$lte:5},isActive:true}])])
  const sales=orders.filter((o:any)=>o.paymentStatus==='Paid'||o.paymentStatus==='Pending'&&o.paymentMethod==='COD').reduce((n:number,o:any)=>n+Number(o.total||0),0)
  return ok(c,{totalProducts:products.length,activeProducts:products.filter((p:any)=>p.isActive).length,totalOrders:orders.length,pendingOrders:orders.filter((o:any)=>o.orderStatus==='Pending').length,completedOrders:orders.filter((o:any)=>o.orderStatus==='Delivered').length,totalSales:sales,recentOrders:orders.slice(-5).reverse(),lowStock})
})

const productPayload=(body:any,includeStock=true,existing?:any)=>{const category=String(body.category||'').trim();const weightGrams=Number(body.weightGrams??existing?.weightGrams);return{name:String(body.name||'').trim(),slug:String(body.slug||'').trim(),sku:String(body.sku||'').trim(),description:String(body.description||''),price:Number(body.price),originalPrice:body.originalPrice?Number(body.originalPrice):undefined,...(includeStock?{stockQuantity:Number(body.stockQuantity)}:{}),weightGrams,color:String(body.color||''),category:category||undefined,fabricDetails:String(body.fabricDetails||''),careInstructions:String(body.careInstructions||''),images:Array.isArray(body.images)?body.images.filter((image:any)=>image&&typeof image.url==='string'&&image.url.trim()):[],isFeatured:Boolean(body.isFeatured),isActive:Boolean(body.isActive),updatedAt:new Date().toISOString()}}
app.get('/api/admin/products',async c=>ok(c,await db(c.env,'find',['products',{}])))
app.post('/api/admin/products',async c=>{const body=await c.req.json<any>();const settings=await db(c.env,'findOne',['storeSettings',{key:'primary'}]);const p=productPayload(body);if(!isProductCategoryAllowed(p.category||'',configuredProductCategoryIds(settings)))return error(c,'Select a configured product category');if(!p.name||!p.slug||!p.sku||!Number.isFinite(p.price)||p.price<0||!isPositiveInteger(p.weightGrams)||!Number.isInteger(Number(p.stockQuantity))||Number(p.stockQuantity)<0)return error(c,'Enter valid product details and a positive shipping weight in grams');if(!p.images.length)return error(c,'Upload at least one product image');const existing=await db(c.env,'findOne',['products',{slug:p.slug}]);if(existing)return error(c,'Slug already exists');const product={...p,_id:crypto.randomUUID(),createdAt:new Date().toISOString()};const saved=await db(c.env,'createProduct',['products',product]);if(!saved.success)return error(c,'Unable to create product',500);return ok(c,{success:true},201)})
app.put('/api/admin/products/:id',async c=>{
 const id=c.req.param('id')
 const existing=await db(c.env,'findOne',['products',{_id:id}])
 if(!existing)return error(c,'Product not found',404)
 const body=await c.req.json<any>()
 const settings=await db(c.env,'findOne',['storeSettings',{key:'primary'}])
 const p=productPayload(body,false,existing)
 if(!isProductCategoryAllowed(p.category||'',configuredProductCategoryIds(settings),existing.category))return error(c,'Select a configured product category')
 if(!p.name||!p.slug||!p.sku||!Number.isFinite(p.price)||p.price<0||!isPositiveInteger(p.weightGrams))return error(c,'Enter valid product details and a positive shipping weight in grams')
 if(!p.images.length)return error(c,'Upload at least one product image')
 await db(c.env,'updateOne',['products',{_id:id},{$set:p}])
 return ok(c,{success:true})
})
app.post('/api/admin/products/:id/stock',async c=>{
 const id=c.req.param('id')
 const body=await c.req.json<any>().catch(()=>null)
 if(!body||typeof body!=='object'||Array.isArray(body))return error(c,'Invalid stock adjustment')
 const action=body.action
 const quantity=Number(body.quantity)
 const expectedStock=Number(body.expectedStock)
 if((action!=='add'&&action!=='remove')||!Number.isSafeInteger(quantity)||quantity<=0||!Number.isSafeInteger(expectedStock)||expectedStock<0)return error(c,'Enter a positive whole quantity and a valid stock action')
 const admin=c.get('adminUser')
 const reason=String(body.reason||'Admin stock adjustment').trim().slice(0,300)
 const result=await db(c.env,'adjustStock',['products',id,action,quantity,expectedStock,reason,admin?._id,new URL(c.req.url).origin])
 for(const product of result.restocked||[])await sendRestockNotifications(c.env,product,product.notificationOrigin||new URL(c.req.url).origin)
 if(result.success)return ok(c,{success:true,previousStock:result.previousStock,stockQuantity:result.stockQuantity})
 if(result.reason==='not-found')return error(c,'Product not found',404)
 if(result.reason==='stock-changed')return c.json({error:'Stock changed while you were editing. Review the current stock and try again.',currentStock:result.currentStock},409)
 if(result.reason==='insufficient-stock')return c.json({error:`Only ${result.currentStock} pieces are currently available to remove.`,currentStock:result.currentStock},409)
 return c.json({error:'Invalid stock adjustment',currentStock:result.currentStock},400)
})
app.delete('/api/admin/products/:id',async c=>{
 const id=c.req.param('id')
 const product=await db(c.env,'findOne',['products',{_id:id}])
 if(!product)return error(c,'Product not found',404)
 const orders=await db(c.env,'find',['orders',{}])
 if(orders.some((order:any)=>order.stockReserved&&order.items?.some((item:any)=>item.productId===id)))return error(c,'This product has an active checkout reservation and cannot be deleted yet.',409)
 if(product.images){
  const imageKeys=new Set<string>()
  for(const image of product.images){
   if(typeof image?.key==='string')imageKeys.add(image.key)
   if(Array.isArray(image?.variants))for(const variant of image.variants)if(typeof variant?.key==='string')imageKeys.add(variant.key)
  }
  for(const key of imageKeys)await c.env.PRODUCT_IMAGES.delete(key)
 }
 await db(c.env,'deleteOne',['products',{_id:id}])
 return ok(c,{success:true})
})

app.post('/api/admin/upload',async c=>{
 const form=await c.req.formData()
 const file=form.get('file')
 if(!(file instanceof File))return error(c,'No file supplied')
 const uploads:{file:File;width?:number}[]=[{file}]
 const variantWidths=[160,480,800,1200]
 for(const width of variantWidths){
  const field=`variant_${width}`
  const variants=form.getAll(field)
  if(variants.length>1)return error(c,'Duplicate responsive image variant')
  const variant=variants[0]
  if(variant===undefined)continue
  if(!(variant instanceof File))return error(c,'Invalid responsive image upload')
  if(variant.type!=='image/webp')return error(c,'Responsive variants must be WebP images',415)
  uploads.push({file:variant,width})
 }
 if(uploads.some(upload=>upload.file.size>10*1024*1024))return error(c,'Image exceeds 10 MB',413)
 for(const upload of uploads){
  const {file}=upload
  if(!['image/jpeg','image/png','image/webp'].includes(file.type))return error(c,'Unsupported image type',415)
  const magic=new Uint8Array(await file.slice(0,12).arrayBuffer())
  const jpeg=magic[0]===255&&magic[1]===216
  const png=magic.slice(0,8).join(',')==='137,80,78,71,13,10,26,10'
  const webp=String.fromCharCode(...magic.slice(0,4))==='RIFF'&&String.fromCharCode(...magic.slice(8,12))==='WEBP'
  const validType=file.type==='image/jpeg'&&jpeg||file.type==='image/png'&&png||file.type==='image/webp'&&webp
  if(!validType)return error(c,'Invalid image file',415)
 }
 const configuredBase=c.env.R2_PUBLIC_URL&&c.env.R2_PUBLIC_URL.includes('images.example.com')?'':c.env.R2_PUBLIC_URL.replace(/\/$/,'')
 const makeUrl=(key:string)=>configuredBase?`${configuredBase}/${key}`:`/api/images/${key}`
 const storedKeys:string[]=[]
 const uploadedVariants:{key:string;url:string;width:number}[]=[]
 let original:{key:string;url:string}|undefined
 try{
  for(const upload of uploads){
   const {file,width}=upload
   const ext=file.type==='image/png'?'png':file.type==='image/webp'?'webp':'jpg'
   const key=`products/${crypto.randomUUID()}.${ext}`
   const bytes=new Uint8Array(await file.arrayBuffer())
   await c.env.PRODUCT_IMAGES.put(key,bytes,{httpMetadata:{contentType:file.type}})
   storedKeys.push(key)
   if(!await c.env.PRODUCT_IMAGES.head(key))throw new Error(`R2 image verification failed for ${key}`)
   const url=makeUrl(key)
   if(width)uploadedVariants.push({key,url,width})
   else original={key,url}
  }
 }catch(error){
  const cleanup=await Promise.allSettled(storedKeys.map(key=>c.env.PRODUCT_IMAGES.delete(key)))
  cleanup.forEach(result=>{if(result.status==='rejected')console.error('Failed to remove an unverified image upload',result.reason)})
  throw error
 }
 if(!original)return error(c,'Original image upload is missing',500)
 return ok(c,{...original,alt:file.name,isMain:false,position:0,variants:uploadedVariants},201)
})
app.delete('/api/admin/images/*',async c=>{const key=new URL(c.req.url).pathname.replace(/^\/api\/admin\/images\//,'');await c.env.PRODUCT_IMAGES.delete(key);return ok(c,{success:true})})
app.get('/api/images/*',async c=>{
 const key=new URL(c.req.url).pathname.replace(/^\/api\/images\//,'')
 const object=await c.env.PRODUCT_IMAGES.get(key)
 if(!object)return error(c,'Image not found',404)
 const headers=new Headers()
 object.writeHttpMetadata(headers)
 headers.set('Cache-Control','public,max-age=31536000,immutable')
 headers.set('CDN-Cache-Control','public,max-age=31536000,immutable')
 headers.set('X-Content-Type-Options','nosniff')
 return new Response(object.body,{headers})
})

app.get('/api/admin/orders',async c=>ok(c,await db(c.env,'find',['orders',{}])))
const adminOrderFilter=(id:string)=>({$or:[{orderNumber:id},{displayOrderNumber:id},{_id:id}]})
app.get('/api/admin/orders/:id',async c=>{const order=await db(c.env,'findOne',['orders',adminOrderFilter(c.req.param('id'))]);return order?ok(c,order):error(c,'Order not found',404)})
app.get('/api/admin/settings',async c=>{
 c.header('Cache-Control','no-store')
 const settings=await db(c.env,'findOne',['storeSettings',{key:'primary'}])
 return ok(c,{...settings,...storeSupportSettings(settings)})
})
const shippingLabelRecord=(order:any)=>({
_id:String(order._id),
orderNumber:String(order.orderNumber||order._id),
displayOrderNumber:String(order.displayOrderNumber||order.orderNumber||order._id),
orderStatus:String(order.orderStatus||'Pending'),
createdAt:typeof order.createdAt==='string'?order.createdAt:'',
deliveryPartner:typeof order.deliveryPartner==='string'?order.deliveryPartner:'',
courierName:typeof order.courierName==='string'?order.courierName:'',
shippingSnapshot:{deliveryPartner:typeof order.shippingSnapshot?.deliveryPartner==='string'?order.shippingSnapshot.deliveryPartner:''},
customer:{
 name:String(order.customer?.name||''),
 phone:String(order.customer?.phone||''),
 address:String(order.customer?.address||''),
 landmark:String(order.customer?.landmark||''),
 city:String(order.customer?.city||''),
 district:String(order.customer?.district||''),
 state:String(order.customer?.state||''),
 pin:String(order.customer?.pin||'')
},
shippingLabelPrintCount:Math.max(0,Number(order.shippingLabelPrintCount)||0),
shippingLabelFirstPrintedAt:typeof order.shippingLabelFirstPrintedAt==='string'?order.shippingLabelFirstPrintedAt:null,
shippingLabelLastPrintedAt:typeof order.shippingLabelLastPrintedAt==='string'?order.shippingLabelLastPrintedAt:null,
shippingLabelLastPrintedBy:typeof order.shippingLabelLastPrintedBy==='string'?order.shippingLabelLastPrintedBy:null
})
app.get('/api/admin/shipping-labels',async c=>{
const query=c.req.query()
const validStatuses=['all','not_printed','printed','reprinted']
const printStatus=validStatuses.includes(query.status||'')?String(query.status):'not_printed'
const search=String(query.search||'').trim().toLowerCase()
const from=String(query.from||'')
const to=String(query.to||'')
const orderStatus=String(query.orderStatus||'').toLowerCase()
const sort=query.sort==='oldest'?'oldest':'newest'
const indiaDateKey=(value:unknown)=>{
 const date=new Date(String(value||''))
 if(Number.isNaN(date.getTime()))return''
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date)
 return `${parts.find(part=>part.type==='year')?.value}-${parts.find(part=>part.type==='month')?.value}-${parts.find(part=>part.type==='day')?.value}`
}
const allOrders=await db(c.env,'find',['orders',{}])
const eligible=allOrders.filter((order:any)=>String(order.orderStatus||'').toLowerCase()!=='cancelled')
const base=eligible.filter((order:any)=>{
 const customer=order.customer||{}
 const text=`${order.displayOrderNumber||''} ${order.orderNumber||order._id} ${customer.name||''} ${customer.phone||''} ${customer.pin||''}`.toLowerCase()
 const date=indiaDateKey(order.createdAt)
 return (!search||text.includes(search))&&(!from||date>=from)&&(!to||date<=to)&&(!orderStatus||String(order.orderStatus||'Pending').toLowerCase()===orderStatus)
})
const countFor=(count:number)=>base.filter((order:any)=>Math.max(0,Number(order.shippingLabelPrintCount)||0)===count).length
const counts={all:base.length,not_printed:countFor(0),printed:countFor(1),reprinted:base.filter((order:any)=>Math.max(0,Number(order.shippingLabelPrintCount)||0)>=2).length}
const matchesStatus=(order:any)=>{
 const count=Math.max(0,Number(order.shippingLabelPrintCount)||0)
 return printStatus==='all'||printStatus==='not_printed'&&count===0||printStatus==='printed'&&count===1||printStatus==='reprinted'&&count>=2
}
const filtered=base.filter(matchesStatus).sort((a:any,b:any)=>{
 const comparison=String(a.createdAt||'').localeCompare(String(b.createdAt||''))
 return sort==='oldest'?comparison:-comparison
})
if(query.idsOnly==='true')return ok(c,{orderIds:filtered.map((order:any)=>String(order._id)),total:filtered.length,counts})
const pageSize=Math.min(100,Math.max(1,Number(query.pageSize)||10))
const total=filtered.length
const totalPages=Math.max(1,Math.ceil(total/pageSize))
const page=Math.min(totalPages,Math.max(1,Number(query.page)||1))
return ok(c,{items:filtered.slice((page-1)*pageSize,page*pageSize).map(shippingLabelRecord),page,pageSize,total,totalPages,counts})
})
app.get('/api/admin/shipping-labels/:id/history',async c=>{
const order=await db(c.env,'findOne',['orders',{_id:c.req.param('id')}])
if(!order)return error(c,'Order not found',404)
const events=await db(c.env,'getShippingLabelPrintHistory',[String(order._id)])
return ok(c,{order:shippingLabelRecord(order),events})
})
app.post('/api/admin/shipping-labels/selected',async c=>{
const body=await c.req.json<any>().catch(()=>null)
if(!body||!Array.isArray(body.orderIds)||!body.orderIds.length||body.orderIds.length>5000)return error(c,'Select between 1 and 5,000 shipping labels.')
const orderIds=body.orderIds.map((id:unknown)=>typeof id==='string'?id.trim():'')
if(orderIds.some((id:string)=>!id)||new Set(orderIds).size!==orderIds.length)return error(c,'Order IDs must be valid and unique.')
const allOrders=await db(c.env,'find',['orders',{}])
const items=orderIds.map((id:string)=>allOrders.find((order:any)=>String(order._id)===id))
if(items.some((order:any)=>!order))return error(c,'One or more selected orders no longer exist.',404)
if(items.some((order:any)=>String(order.orderStatus||'').toLowerCase()==='cancelled'))return error(c,'Cancelled orders cannot be selected for shipping labels.',409)
return ok(c,{items:items.map(shippingLabelRecord)})
})
app.post('/api/admin/shipping-labels/confirm',async c=>{
const body=await c.req.json<any>().catch(()=>null)
if(!body||typeof body!=='object'||Array.isArray(body)||!Array.isArray(body.orderIds)||!body.orderIds.length||body.orderIds.length>5000)return error(c,'Select between 1 and 5,000 shipping labels to confirm.')
const orderIds=body.orderIds.map((id:unknown)=>typeof id==='string'?id.trim():'')
if(orderIds.some((id:string)=>!id)||new Set(orderIds).size!==orderIds.length)return error(c,'Order IDs must be valid and unique.')
const batchId=String(body.batchId||'')
if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(batchId))return error(c,'A valid print confirmation ID is required.')
if(body.action!=='print'&&body.action!=='manual_confirmation')return error(c,'Invalid print confirmation action.')
const admin=c.get('adminUser')
const printedBy=String(admin.username||admin.email||admin._id||'')
if(!printedBy)return error(c,'Administrator identity is unavailable.',403)
const result=await db(c.env,'confirmShippingLabelPrints',[orderIds,batchId,printedBy,body.action])
if(!result.success){
 if(result.reason==='order-not-found')return error(c,'One or more selected orders no longer exist.',404)
 if(result.reason==='cancelled-order')return error(c,'Cancelled orders cannot have shipping labels confirmed.',409)
 return error(c,'Invalid shipping label confirmation.')
}
return ok(c,result)
})
app.post('/api/admin/orders/:id/issue-access',async c=>{
 const body=await c.req.json<any>().catch(()=>null)
 if(body?.ownerVerified!==true)return error(c,'Confirm that customer ownership was verified before issuing access.',400)
 const order=await db(c.env,'findOne',['orders',adminOrderFilter(c.req.param('id'))])
 if(!order)return error(c,'Order not found',404)
 const accessToken=crypto.randomUUID()
 const issuedAt=new Date().toISOString()
 await db(c.env,'updateOne',['orders',{_id:order._id},{$set:{accessToken,accessTokenIssuedAt:issuedAt,accessTokenIssuedBy:String(c.get('adminUser')?._id||''),accessTokenScope:'single-order',updatedAt:issuedAt}}])
 return ok(c,{success:true,accessUrl:`/order-confirmation/${encodeURIComponent(order.displayOrderNumber||order.orderNumber||order._id)}#access=${encodeURIComponent(accessToken)}`})
})
app.put('/api/admin/orders/:id',async c=>{
  const id=c.req.param('id')
  const order=await db(c.env,'findOne',['orders',adminOrderFilter(id)])
  if(!order)return error(c,'Order not found',404)
  const body=await c.req.json<any>().catch(()=>null)
  if(!body||typeof body!=='object'||Array.isArray(body))return error(c,'Invalid order update')
  const valid=['Pending','Confirmed','Processing','Packed','Shipped','Delivered','Cancelled']
  if(typeof body.orderStatus!=='string'||!valid.includes(body.orderStatus))return error(c,'Invalid order status')
  const trackingNumber=String(body.trackingNumber||'').trim()
  const courierName=String(body.courierName||'').trim()
  const adminNotes=String(body.adminNotes||'').trim()
  if(trackingNumber.length>200||courierName.length>200||adminNotes.length>4000)return error(c,'Order tracking or notes exceed the allowed length')
  const updates={orderStatus:body.orderStatus,trackingNumber,courierName,adminNotes,updatedAt:new Date().toISOString()}
 const result=await db(c.env,'updateOrder',['orders',{_id:order._id},updates,String(c.get('adminUser')?._id||'')])
 for(const product of result.restocked||[])await sendRestockNotifications(c.env,product,product.notificationOrigin||new URL(c.req.url).origin)
 return ok(c,result.order)
})
app.put('/api/admin/orders/:id/status',async c=>{const id=c.req.param('id');const body=await c.req.json<any>().catch(()=>null);const valid=['Pending','Confirmed','Processing','Packed','Shipped','Delivered','Cancelled'];if(!body||!valid.includes(body.orderStatus))return error(c,'Invalid order status');const order=await db(c.env,'findOne',['orders',adminOrderFilter(id)]);if(!order)return error(c,'Order not found',404);const updates={orderStatus:body.orderStatus,updatedAt:new Date().toISOString()};const result=await db(c.env,'updateOrder',['orders',{_id:order._id},updates,String(c.get('adminUser')?._id||'')]);for(const product of result.restocked||[])await sendRestockNotifications(c.env,product,product.notificationOrigin||new URL(c.req.url).origin);return ok(c,{success:true,...result.order})})
app.put('/api/admin/settings',async c=>{
  const body=await c.req.json<any>()
  const existing=await db(c.env,'findOne',['storeSettings',{key:'primary'}])
  const shippingFee=Number(body.shippingFee??existing?.shippingFee??0)
  if(!Number.isFinite(shippingFee)||shippingFee<0)return error(c,'Invalid shipping fee',400)
   const previousDeliveryPartners=existing?.deliveryPartners||{}
   const deliveryPartnerInput=body.deliveryPartners&&typeof body.deliveryPartners==='object'?body.deliveryPartners:{}
   const deliveryPartners={
    'ST Courier':{
     shippingFee:Number(deliveryPartnerInput['ST Courier']?.shippingFee??previousDeliveryPartners['ST Courier']?.shippingFee??shippingFee),
     deliveryAvailable:deliveryPartnerInput['ST Courier']?.deliveryAvailable===undefined?Boolean(previousDeliveryPartners['ST Courier']?.deliveryAvailable??true):Boolean(deliveryPartnerInput['ST Courier'].deliveryAvailable),
     codAvailable:deliveryPartnerInput['ST Courier']?.codAvailable===undefined?Boolean(previousDeliveryPartners['ST Courier']?.codAvailable??true):Boolean(deliveryPartnerInput['ST Courier'].codAvailable)
    },
    'India Post':{
     shippingFee:Number(deliveryPartnerInput['India Post']?.shippingFee??previousDeliveryPartners['India Post']?.shippingFee??shippingFee),
     deliveryAvailable:deliveryPartnerInput['India Post']?.deliveryAvailable===undefined?Boolean(previousDeliveryPartners['India Post']?.deliveryAvailable??true):Boolean(deliveryPartnerInput['India Post'].deliveryAvailable),
     codAvailable:deliveryPartnerInput['India Post']?.codAvailable===undefined?Boolean(previousDeliveryPartners['India Post']?.codAvailable??true):Boolean(deliveryPartnerInput['India Post'].codAvailable)
    }
   }
   if(Object.values(deliveryPartners).some((partner:any)=>!Number.isFinite(partner.shippingFee)||partner.shippingFee<0))return error(c,'Invalid courier shipping fee',400)
  let banners=existing?.banners
  if(body.banners!==undefined){
    if(!Array.isArray(body.banners)||body.banners.length<1||body.banners.length>6)return error(c,'Add between one and six banner slides',400)
    const existingProductIds=new Set<string>((Array.isArray(existing?.banners)?existing.banners:[]).flatMap((slide:any)=>typeof slide?.productId==='string'?[slide.productId]:[]))
    banners=[]
    for(const slide of body.banners){
      const image=String(slide?.image||'').trim()
      const title=String(slide?.title||'').trim()
      const buttonText=String(slide?.buttonText||'').trim()
      const requestedLink=String(slide?.link||'').trim()
      const imageKey=String(slide?.imageKey||'').trim()
      if(slide?.productId!==undefined&&typeof slide.productId!=='string')return error(c,'Invalid selected saree reference',400)
      const productId=typeof slide?.productId==='string'?slide.productId.trim():''
      if(productId.length>200)return error(c,'Invalid selected saree reference',400)
      const product=productId?await db(c.env,'findOne',['products',{_id:productId,isActive:true}]):null
      if(productId&&!product&&!existingProductIds.has(productId))return error(c,'The selected saree is unavailable or unpublished',400)
      if(product&&(typeof product.slug!=='string'||!product.slug.trim()))return error(c,'The selected saree has no valid product route',400)
      const link=product?`/products/${encodeURIComponent(product.slug)}`:requestedLink
      const safeImage=(image.startsWith('/')&&!image.startsWith('//'))||/^https:\/\//i.test(image)
      const safeLink=link.startsWith('/')&&!link.startsWith('//')&&!link.includes('\\')
      if(!safeImage||image.length>2048||!title||title.length>100||!buttonText||buttonText.length>30||!safeLink||link.length>200)return error(c,'Invalid banner slide',400)
      if(imageKey&&!/^products\/[A-Za-z0-9._-]+$/.test(imageKey))return error(c,'Invalid banner image reference',400)
      banners.push({image,imageKey:imageKey||undefined,title,buttonText,link,...(productId?{productId}:{})})
    }
  }
  let categoryImages=existing?.categoryImages
  if(body.categoryImages!==undefined){
    if(!Array.isArray(body.categoryImages))return error(c,'Invalid Discover category configuration',400)
    const seen=new Set<string>()
    categoryImages=[]
    for(const category of body.categoryImages){
      const id=String(category?.id||'')
      const title=String(category?.title||'').trim()
      const image=String(category?.image||'').trim()
      const imageKey=String(category?.imageKey||'').trim()
      const safeImage=!image||(image.startsWith('/')&&!image.startsWith('//'))||/^https:\/\//i.test(image)
      if(!/^[-a-z0-9]+$/.test(id)||seen.has(id)||title.length<2||title.length>80||!safeImage||image.length>2048)return error(c,'Invalid Discover category configuration',400)
      if(imageKey&&(!image||!/^products\/[A-Za-z0-9._-]+$/.test(imageKey)))return error(c,'Invalid Discover category image reference',400)
      seen.add(id)
      categoryImages.push({id,title,image,imageKey:imageKey||undefined})
    }
  }
  const settings={storeName:String(body.storeName??existing?.storeName??'Nila Collectionz'),tagline:String(body.tagline??existing?.tagline??''),whatsappNumber:String(body.whatsappNumber??existing?.whatsappNumber??''),contactEmail:String(body.contactEmail??existing?.contactEmail??''),instagramUrl:String(body.instagramUrl??existing?.instagramUrl??''),address:String(body.address??existing?.address??''),shippingFee,codEnabled:false,deliveryPartners,announcementText:String(body.announcementText??existing?.announcementText??''),banners,categoryImages,updatedAt:new Date().toISOString()}
  if(existing)await db(c.env,'updateOne',['storeSettings',{key:'primary'},{$set:{key:'primary',...settings}}])
  else await db(c.env,'insertOne',['storeSettings',{key:'primary',...settings}])
  return ok(c,{success:true})
})

app.get('/api/admin/shipping/config',async c=>ok(c,{_id:'primary',version:1,updatedAt:new Date().toISOString()}))
app.put('/api/admin/shipping/config',async c=>ok(c,{success:true}))

app.get('/api/admin/shipping/rates',async c=>ok(c,{rateUnit:'per-kg',ratesPerKgPaise:await getShippingRates(c.env)}))
app.put('/api/admin/shipping/rates',async c=>{
 const body=await c.req.json<any>().catch(()=>null)
 const rates=body?.ratesPerKgPaise
 if(!rates||typeof rates!=='object'||Array.isArray(rates))return error(c,'Shipping rates are invalid')
 const nextRates={} as Record<ShippingPartner,number>
 for(const partner of ['ST Courier','India Post'] as const){
  const rate=Number(rates[partner])
  if(!Number.isSafeInteger(rate)||rate<0)return error(c,`Enter a valid ${partner} rate per kilogram`)
  nextRates[partner]=rate
 }
 const current:any=await db(c.env,'findOne',['shippingCourierRates',{_id:'primary'}])
 const settings:any={...(current||{}),_id:'primary',rateUnit:'per-kg',rateConfigurationVersion:3,ratesPerKgPaise:nextRates,updatedAt:new Date().toISOString()}
 delete settings.rates
 delete settings.ratesPerSareePaise
 delete settings.legacyWeightRates
 if(current)await db(c.env,'setShippingRates',['shippingCourierRates',nextRates])
 else await db(c.env,'insertOne',['shippingCourierRates',settings])
 return ok(c,{success:true,rateUnit:'per-kg',ratesPerKgPaise:nextRates,updatedAt:settings.updatedAt})
})

app.post('/api/admin/shipping/calculate',async c=>{
 const body=await c.req.json<any>().catch(()=>null)
 const partner=body?.deliveryPartner
 const totalWeightGrams=Number(body?.totalWeightGrams)
 if(!isShippingPartner(partner))return error(c,'Choose a valid delivery method')
 if(!isPositiveInteger(totalWeightGrams))return error(c,'Enter a positive shipment weight in grams')
 const calculation=await calculateShippingCharge(c.env,partner,totalWeightGrams,body?.state)
 if('error' in calculation)return error(c,calculation.error,calculation.status)
 return ok(c,{state:calculation.state,totalWeightGrams:calculation.totalWeightGrams,billedWeightKg:calculation.billedWeightKg,ratePerKgPaise:calculation.ratePerKgPaise,shippingChargePaise:calculation.shippingChargePaise})
})

app.get('/api/shipping/options',async c=>ok(c,{configured:true,rateUnit:'per-kg',ratesPerKgPaise:await getShippingRates(c.env)}))
app.post('/api/shipping/quote',async c=>{
 const body=await c.req.json<any>().catch(()=>null)
 const pinCode=String(body?.pinCode||'').trim()
 if(!isPinCode(pinCode))return error(c,'Enter a valid six-digit PIN code',400)
 const partner=body?.deliveryPartner
 if(!isShippingPartner(partner))return error(c,'Choose a valid delivery method',400)
 const result=await quoteCartShipping(c.env,pinCode,body?.state,partner,body?.items)
 if('error' in result)return error(c,result.error,result.status)
 return ok(c,{...result.quote,snapshot:result.snapshot})
})

app.post('/api/orders',async c=>{
 const body=await c.req.json<any>().catch(()=>null)
 if(!body?.customer||!Array.isArray(body.items)||!body.items.length)return error(c,'Customer and items are required')
 const policyAcceptance=body.policyAcceptance
 if(policyAcceptance?.accepted!==true||!policyAcceptance.versions||typeof policyAcceptance.versions!=='object'||Array.isArray(policyAcceptance.versions))return error(c,'Accept all current website policies before placing your order.')
 const acceptedPolicySnapshots=[]
 for(const policy of POLICY_DEFINITIONS){
  if(Number(policyAcceptance.versions[policy.id])!==POLICY_VERSION)return error(c,'A policy has been updated. Review the current policies and accept them again.',409)
  acceptedPolicySnapshots.push(policySnapshot(policy))
 }
 if(Object.keys(policyAcceptance.versions).length!==POLICY_IDS.length)return error(c,'Accept all current website policies before placing your order.')
 const recordedPolicyAcceptance={acceptedAt:new Date().toISOString(),policies:acceptedPolicySnapshots}
 const normalizedMobile=normalizeIndianMobile(body.customer.phone||body.customer.mobileNumber)
 if(!normalizedMobile)return error(c,'Enter a valid Indian mobile number')
 const deliveryPartner=body.deliveryPartner
 if(!isShippingPartner(deliveryPartner))return error(c,'Choose a valid delivery method',400)
 const shippingQuote=await quoteCartShipping(c.env,String(body.customer.pin||'').trim(),body.customer.state,deliveryPartner,body.items)
 if('error' in shippingQuote)return error(c,shippingQuote.error,shippingQuote.status)
 const expectedTotalPaise=Number(body.expectedTotalPaise)
 if(!isNonNegativeInteger(expectedTotalPaise))return error(c,'Confirm the current order total before placing your order')
 if(expectedTotalPaise!==shippingQuote.quote.totalPaise||body.expectedQuoteVersion!==shippingQuote.quote.quoteVersion)return c.json({error:'Shipping or product pricing changed. Review the updated total and confirm again.',requiresConfirmation:true,quote:shippingQuote.quote},409)
 const shippingFee=shippingQuote.quote.shippingFee
 if(body.paymentMethod!==undefined&&body.paymentMethod!=='ONLINE')return error(c,'Cash on Delivery is unavailable')
 let subtotal=0
 let discountAmount=0
 const items=[]
 for(const line of body.items){
  const product=await db(c.env,'findOne',['products',{_id:line.productId,isActive:true}])
  if(!product)return error(c,'One or more products are unavailable',409)
  const quantity=Number(line.quantity)
  if(!Number.isInteger(quantity)||quantity<1||quantity>Number(product.stockQuantity||0))return error(c,'Requested quantity is unavailable',409)
  const unitPrice=Number(product.price)
  const originalUnitPrice=Number(product.originalPrice??unitPrice)
  items.push({productId:product._id,name:product.name,sku:product.sku,category:product.category,unitPrice,originalUnitPrice,quantity,total:unitPrice*quantity,image:product.images?.[0]?.url||''})
  subtotal+=unitPrice*quantity
  discountAmount+=Math.max(0,originalUnitPrice-unitPrice)*quantity
 }
 if(!Number.isSafeInteger(shippingFee*100)||shippingFee*100<0)return error(c,'Delivery partner shipping configuration is invalid',503)
 const total=subtotal+shippingFee
 if(Math.round(total*100)!==shippingQuote.quote.totalPaise)return c.json({error:'Order pricing changed. Review the updated total and confirm again.',requiresConfirmation:true,quote:shippingQuote.quote},409)
 const orderNumber=`NC-${Date.now().toString().slice(-8)}-${crypto.randomUUID().slice(0,4).toUpperCase()}`
 const reservationToken=crypto.randomUUID()
 const accessToken=crypto.randomUUID()
 const expiresAt=Date.now()+15*60*1000
 const customer={...body.customer,normalizedMobile}
 const order={orderNumber,customer,items,subtotal,discountAmount,shippingFee,deliveryPartner,shippingSnapshot:shippingQuote.snapshot,courierName:deliveryPartner,total,paymentMethod:'ONLINE',paymentStatus:'Pending',orderStatus:'Pending',policyAcceptance:recordedPolicyAcceptance,reservationToken,accessToken,stockReservationExpiresAt:expiresAt,notificationOrigin:new URL(c.req.url).origin,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()}
 const result=await db(c.env,'reserveOrder',['orders',order])
 for(const product of result.restocked||[])await sendRestockNotifications(c.env,product,product.notificationOrigin||new URL(c.req.url).origin)
 if(!result.success)return error(c,result.reason==='unavailable'?'Requested quantity is no longer available':'Unable to reserve product stock',409)
 return ok(c,{orderId:orderNumber,orderNumber,displayOrderNumber:result.order.displayOrderNumber,total,customerId:result.order.customerId,reservationToken,accessToken,stockReservationExpiresAt:expiresAt},201)
})
app.post('/api/orders/:id/cancel-reservation',async c=>{
 const body=await c.req.json<any>().catch(()=>null)
 const token=String(body?.reservationToken||'')
 if(!token)return error(c,'Reservation token is required',400)
 const reason=['payment_failed','checkout_abandoned'].includes(String(body?.reason))?String(body.reason):'checkout_abandoned'
 const result=await db(c.env,'releaseReservation',['orders',{orderNumber:c.req.param('id')},token,reason])
 for(const product of result.restocked||[])await sendRestockNotifications(c.env,product,product.notificationOrigin||new URL(c.req.url).origin)
 if(!result.success&&result.reason==='not-found')return error(c,'Order not found',404)
 if(!result.success&&result.reason==='unauthorized')return error(c,'Invalid reservation token',403)
 return ok(c,{success:true,alreadyReleased:Boolean(result.alreadyReleased)})
})
app.get('/api/orders/:id',async c=>{
 const id=c.req.param('id')
 const order=await db(c.env,'findOne',['orders',{$or:[{orderNumber:id},{displayOrderNumber:id}]}])
 if(!order)return error(c,'Order not found',404)
 const admin=await authenticatedAdmin(c)
 const suppliedAccessToken=c.req.header('x-order-access-token')||''
 if(!admin&&!orderTokenMatches(String(order.accessToken||''),suppliedAccessToken))return error(c,'Unauthorized order access',403)
 const publicOrderData={...order}
 delete publicOrderData.reservationToken
 delete publicOrderData.accessToken
 delete publicOrderData.notificationOrigin
 return ok(c,publicOrderData)
})

app.post('/api/payments/create-order',async c=>{
 const body=await c.req.json<any>().catch(()=>null)
 if(!body?.orderId)return error(c,'Order reference is required')
 const order=await db(c.env,'findOne',['orders',{orderNumber:body.orderId,paymentMethod:'ONLINE'}])
 if(!order)return error(c,'Order not found',404)
 if(!orderTokenMatches(String(order.accessToken||''),String(body.accessToken||'')))return error(c,'Unauthorized order access',403)
 if(!order.stockReserved||Number(order.stockReservationExpiresAt)<=Date.now())return error(c,'This checkout reservation has expired. Please return to your cart and try again.',410)
 if(!isOrderShippingSnapshotValid(order))return error(c,'The saved delivery method or shipping charge is invalid',409)
 const missingCredentials=['RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET'].filter(name=>!c.env[name as 'RAZORPAY_KEY_ID'|'RAZORPAY_KEY_SECRET']?.trim())
 if(missingCredentials.length){
  console.error('Razorpay order creation blocked: credentials are not configured',{missingCredentials})
  return error(c,'Payment service is not configured',503)
 }
 const amountPaise=Math.round(Number(order.total)*100)
 if(!Number.isSafeInteger(amountPaise)||amountPaise<=0)return error(c,'Unable to create payment order',500)
 if(order.razorpayOrderId)return ok(c,{key:c.env.RAZORPAY_KEY_ID,razorpayOrderId:order.razorpayOrderId,amount:amountPaise,currency:'INR'})
 const auth=btoa(`${c.env.RAZORPAY_KEY_ID}:${c.env.RAZORPAY_KEY_SECRET}`)
 let res:Response
 try{
  res=await fetch('https://api.razorpay.com/v1/orders',{method:'POST',headers:{Authorization:`Basic ${auth}`,'content-type':'application/json'},body:JSON.stringify({amount:amountPaise,currency:'INR',receipt:order.orderNumber})})
 }catch{
  console.error('Razorpay order creation failed',{status:null,code:'NETWORK_ERROR',description:sanitizeRazorpayLogText('Razorpay API request failed before receiving an HTTP response',[c.env.RAZORPAY_KEY_ID,c.env.RAZORPAY_KEY_SECRET,order.accessToken,order.reservationToken])})
  return error(c,'Unable to create payment order',502)
 }
 if(!res.ok){
  const failure=await res.json<any>().catch(()=>null)
  const providerError=failure?.error||{}
  const sensitiveValues=[c.env.RAZORPAY_KEY_ID,c.env.RAZORPAY_KEY_SECRET,order.accessToken,order.reservationToken,...Object.values(order.customer||{})]
  const code=sanitizeRazorpayLogText(providerError.code,sensitiveValues).replace(/[^A-Za-z0-9_.-]/g,'').slice(0,80)||'UNKNOWN'
  console.error('Razorpay order creation failed',{status:res.status,code,description:sanitizeRazorpayLogText(providerError.description,sensitiveValues)||'No description provided'})
  return error(c,'Unable to create payment order',502)
 }
 const rz=await res.json<any>()
 if(!rz?.id||Number(rz.amount)!==amountPaise||rz.currency!=='INR'){
  console.error('Razorpay order creation returned an unexpected response',{status:res.status,code:'INVALID_RESPONSE',description:'The returned order ID, amount, or currency did not match the request'})
  return error(c,'Unable to create payment order',502)
 }
 await db(c.env,'updateOne',['orders',{orderNumber:order.orderNumber},{$set:{razorpayOrderId:rz.id,updatedAt:new Date().toISOString()}}])
 return ok(c,{key:c.env.RAZORPAY_KEY_ID,razorpayOrderId:rz.id,amount:rz.amount,currency:'INR'})
})
app.post('/api/payments/verify',async c=>{
 const body=await c.req.json<any>().catch(()=>null)
 if(!body?.razorpay_order_id||!body?.razorpay_payment_id||!body?.razorpay_signature)return error(c,'Invalid payment response')
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(c.env.RAZORPAY_KEY_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const signature=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(`${body.razorpay_order_id}|${body.razorpay_payment_id}`))
 const expected=Array.from(new Uint8Array(signature)).map(byte=>byte.toString(16).padStart(2,'0')).join('')
 if(expected!==body.razorpay_signature)return error(c,'Payment signature mismatch',400)
 const order=await db(c.env,'findOne',['orders',{razorpayOrderId:body.razorpay_order_id}])
 if(!order||!orderTokenMatches(String(order.accessToken||''),String(body.accessToken||'')))return error(c,'Unauthorized order access',403)
 if(!isOrderShippingSnapshotValid(order))return error(c,'The saved delivery method or shipping charge is invalid',409)
 const result=await db(c.env,'completeReservedPayment',['orders',{razorpayOrderId:body.razorpay_order_id},{razorpayPaymentId:body.razorpay_payment_id}])
 for(const product of result.restocked||[])await sendRestockNotifications(c.env,product,product.notificationOrigin||new URL(c.req.url).origin)
 if(!result.success)return error(c,result.reason==='reservation-released'?'The stock reservation expired before payment confirmation. Please contact support.':'Order not found',409)
 return ok(c,{orderId:result.order.orderNumber,success:true})
})
app.post('/api/payments/webhook',async c=>{
 const webhookSecret=c.env.RAZORPAY_WEBHOOK_SECRET
 if(!webhookSecret)return error(c,'Webhook signing secret is not configured',503)
 const raw=await c.req.text()
 const signature=c.req.header('x-razorpay-signature')||''
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(webhookSecret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const computed=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(raw))
 const expected=Array.from(new Uint8Array(computed)).map(byte=>byte.toString(16).padStart(2,'0')).join('')
 if(signature!==expected)return error(c,'Invalid webhook signature',400)
 const event=JSON.parse(raw)
 const payment=event.payload?.payment?.entity
 if(event.event==='payment.captured'&&payment?.order_id){
  const result=await db(c.env,'completeReservedPayment',['orders',{razorpayOrderId:payment.order_id},{razorpayPaymentId:payment.id}])
  if(!result.success)console.error('Captured payment has no active stock reservation',payment.order_id,result.reason)
  for(const product of result.restocked||[])await sendRestockNotifications(c.env,product,product.notificationOrigin)
 }else if(event.event==='payment.failed'&&payment?.order_id){
  const order=await db(c.env,'findOne',['orders',{razorpayOrderId:payment.order_id}])
  if(order?.reservationToken){
   const result=await db(c.env,'releaseReservation',['orders',{orderNumber:order.orderNumber},order.reservationToken,'payment_failed'])
   for(const product of result.restocked||[])await sendRestockNotifications(c.env,product,product.notificationOrigin)
  }
 }
 return ok(c,{received:true})
})

app.get('/api/settings',async c=>{
 c.header('Cache-Control','no-store')
 const settings=await db(c.env,'findOne',['storeSettings',{key:'primary'}])
 if(settings){
  const deliveryPartners=settings.deliveryPartners&&typeof settings.deliveryPartners==='object'?settings.deliveryPartners:{}
  const configured=Object.values(deliveryPartners).some((partner:any)=>partner&&typeof partner.shippingFee==='number'||partner&&typeof partner.shippingFee==='string')
  return ok(c,{...settings,...storeSupportSettings(settings),deliveryPartners,deliveryConfigurationAvailable:configured})
 }
 return ok(c,{...DEFAULT_POLICY_SUPPORT,tagline:'The Grace of Cotton, The Beauty of Tradition.',codEnabled:false,deliveryPartners:{},deliveryConfigurationAvailable:false})
})
app.all('*',async c=>{const url=new URL(c.req.url);if(url.pathname.startsWith('/api/'))return error(c,'Endpoint not found',404);return c.env.ASSETS.fetch(c.req.raw)})

export default app


