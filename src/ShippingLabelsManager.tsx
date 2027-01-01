import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, CircleAlert, Clock3, Eye, FilterX, MoreHorizontal, PackageCheck, Printer, RefreshCw, Search } from 'lucide-react'
import { LABELS_PER_PAGE, ShippingLabelPreview, senderFromSettings, shippingLabelPages, type SenderAddress, type ShippingLabelOrder } from './ShippingLabels'
import { AdminFilterDatePicker, AdminFilterDropdown } from './AdminFilterControls'
import { getOrderDisplayNumber } from './order-numbers'
import { useAdminToasts } from './useAdminToasts'
import './shipping-labels-management.css'

type PrintStatus='not_printed'|'printed'|'reprinted'
type ShippingLabelRecord=ShippingLabelOrder&{
 createdAt:string
 shippingLabelPrintCount:number
 shippingLabelFirstPrintedAt:string|null
 shippingLabelLastPrintedAt:string|null
 shippingLabelLastPrintedBy:string|null
 customer:NonNullable<ShippingLabelOrder['customer']>
}
type LabelCounts={all:number;not_printed:number;printed:number;reprinted:number}
type LabelPage={items:ShippingLabelRecord[];page:number;pageSize:number;total:number;totalPages:number;counts:LabelCounts}
type PrintEvent={id:string;orderId:string;batchId:string;printedAt:string;printedBy:string;action:'print'|'reprint'|'manual_confirmation'}
type PendingPrint={batchId:string;orders:ShippingLabelRecord[]}
const PAGE_SIZE=10
const ORDER_STATUSES=['Pending','Confirmed','Processing','Packed','Shipped','Delivered']
const EMPTY_COUNTS:LabelCounts={all:0,not_printed:0,printed:0,reprinted:0}
const PENDING_PRINT_KEY='nila-shipping-label-pending-confirmation'
const PENDING_MANUAL_KEY='nila-shipping-label-pending-manual-confirmation'

async function api<T>(path:string,init?:RequestInit):Promise<T>{
 const response=await fetch(path,{...init,headers:{...(init?.headers||{}),...(init?.body?{'content-type':'application/json'}:{})}})
 if(response.status===401||response.status===403)window.dispatchEvent(new Event('nila-admin-unauthorized'))
 const data=await response.json().catch(()=>null) as (T&{error?:string})|null
 if(!response.ok)throw new Error(data?.error||`Request failed (${response.status})`)
 if(!data)throw new Error('The server returned an invalid response')
 return data
}

function formattedDate(value?:string|null){
 if(!value)return'—'
 const date=new Date(value)
 return Number.isNaN(date.getTime())?'—':new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(date)
}

function printStatus(count:number):PrintStatus{
 return count===0?'not_printed':count===1?'printed':'reprinted'
}

function statusLabel(status:PrintStatus){
 return status==='not_printed'?'Not Printed':status==='printed'?'Printed':'Reprinted'
}

function hasSavedCourier(order:ShippingLabelOrder){
 return [order.deliveryPartner,order.shippingSnapshot?.deliveryPartner,order.courierName].some(value=>typeof value==='string'&&value.trim().length>0)
}

function ShippingLabelsManager({active}:{active:boolean}){
 const {notify}=useAdminToasts()
 const [status,setStatus]=useState<PrintStatus>('not_printed')
 const [search,setSearch]=useState('')
 const [from,setFrom]=useState('')
 const [to,setTo]=useState('')
 const [orderStatus,setOrderStatus]=useState('')
 const [sort,setSort]=useState<'newest'|'oldest'>('newest')
 const [page,setPage]=useState(1)
 const [result,setResult]=useState<LabelPage>({items:[],page:1,pageSize:PAGE_SIZE,total:0,totalPages:1,counts:EMPTY_COUNTS})
 const [loading,setLoading]=useState(true)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [selected,setSelected]=useState<Map<string,ShippingLabelRecord>>(new Map())
 const [previewOrders,setPreviewOrders]=useState<ShippingLabelRecord[]>([])
 const [labelsPerSheet,setLabelsPerSheet]=useState(LABELS_PER_PAGE)
 const [sender,setSender]=useState<SenderAddress>(()=>senderFromSettings(null))
 const [menuOrderId,setMenuOrderId]=useState('')
 const menuRef=useRef<HTMLDivElement>(null)
 const [manualTarget,setManualTarget]=useState<ShippingLabelRecord|null>(null)
 const [manualBatchId,setManualBatchId]=useState('')
 const [historyTarget,setHistoryTarget]=useState<ShippingLabelRecord|null>(null)
 const [history,setHistory]=useState<PrintEvent[]>([])
 const [historyLoading,setHistoryLoading]=useState(false)
 const [reprintWarning,setReprintWarning]=useState(false)
 const [reprintOrders,setReprintOrders]=useState<ShippingLabelRecord[]>([])
 const [pendingPrint,setPendingPrint]=useState<PendingPrint|null>(null)
 const [confirmOpen,setConfirmOpen]=useState(false)
 const [partialMode,setPartialMode]=useState(false)
 const [partialSelection,setPartialSelection]=useState<Set<string>>(new Set())

 const params=useMemo(()=>{
  const query=new URLSearchParams({status,page:String(page),pageSize:String(PAGE_SIZE),sort})
  if(search.trim())query.set('search',search.trim())
  if(from)query.set('from',from)
  if(to)query.set('to',to)
  if(orderStatus)query.set('orderStatus',orderStatus)
  return query
 },[status,page,sort,search,from,to,orderStatus])

 const load=useCallback(async()=>{
  setLoading(true);setError('')
  try{setResult(await api<LabelPage>(`/api/admin/shipping-labels?${params}`))}
  catch(reason){setError(reason instanceof Error?reason.message:'Unable to load shipping labels.')}
  finally{setLoading(false)}
 },[params])

 useEffect(()=>{
  if(!active)return
  let isCurrent=true
  const loadPage=async()=>{
   try{
    const data=await api<LabelPage>(`/api/admin/shipping-labels?${params}`)
    if(isCurrent){setResult(data);setError('')}
   }catch(reason){
    if(isCurrent)setError(reason instanceof Error?reason.message:'Unable to load shipping labels.')
   }finally{
    if(isCurrent)setLoading(false)
   }
  }
  void loadPage()
  return()=>{isCurrent=false}
 },[active,params])
 useEffect(()=>{
  if(!active)return
  let isCurrent=true
  void api<any>('/api/admin/settings').then(data=>{if(isCurrent)setSender(senderFromSettings(data))}).catch(reason=>{if(isCurrent)setError(reason instanceof Error?reason.message:'Unable to load dispatch settings.')})
  return()=>{isCurrent=false}
 },[active])
 useEffect(()=>{
  if(!active)return
  let isCurrent=true
  const restore=async()=>{
   try{
    const rawPrint=sessionStorage.getItem(PENDING_PRINT_KEY)
    if(rawPrint){
     const pending=JSON.parse(rawPrint) as {batchId?:string;orderIds?:string[]}
     if(typeof pending.batchId==='string'&&Array.isArray(pending.orderIds)&&pending.orderIds.length){
      const data=await api<{items:ShippingLabelRecord[]}>('/api/admin/shipping-labels/selected',{method:'POST',body:JSON.stringify({orderIds:pending.orderIds})})
      if(isCurrent){setPendingPrint({batchId:pending.batchId,orders:data.items});setConfirmOpen(true)}
      return
     }
     sessionStorage.removeItem(PENDING_PRINT_KEY)
    }
    const rawManual=sessionStorage.getItem(PENDING_MANUAL_KEY)
    if(rawManual){
     const pending=JSON.parse(rawManual) as {batchId?:string;orderId?:string}
     if(typeof pending.batchId==='string'&&typeof pending.orderId==='string'){
      const data=await api<{items:ShippingLabelRecord[]}>('/api/admin/shipping-labels/selected',{method:'POST',body:JSON.stringify({orderIds:[pending.orderId]})})
      if(isCurrent){setManualBatchId(pending.batchId);setManualTarget(data.items[0]||null)}
      return
     }
     sessionStorage.removeItem(PENDING_MANUAL_KEY)
    }
   }catch(reason){if(isCurrent)setError(reason instanceof Error?reason.message:'Unable to restore the pending print confirmation.')}
  }
  void restore()
  return()=>{isCurrent=false}
 },[active])
 useEffect(()=>{
  if(!menuOrderId)return
  const close=(event:PointerEvent)=>{
   if(event.target instanceof Node&&!menuRef.current?.contains(event.target))setMenuOrderId('')
  }
  const escape=(event:KeyboardEvent)=>{if(event.key==='Escape')setMenuOrderId('')}
  document.addEventListener('pointerdown',close)
  document.addEventListener('keydown',escape)
  return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape)}
 },[menuOrderId])

 const selectedOrders=Array.from(selected.values())
 const selectedSheetCount=shippingLabelPages(selectedOrders,labelsPerSheet,sender).length
 const pageIds=result.items.map(item=>item._id)
 const allPageSelected=pageIds.length>0&&pageIds.every(id=>selected.has(id))
 const somePageSelected=pageIds.some(id=>selected.has(id))
 const headerCheckboxRef=(input:HTMLInputElement|null)=>{if(input)input.indeterminate=somePageSelected&&!allPageSelected}
 const updateSelection=(records:ShippingLabelRecord[],selectedState:boolean)=>{
  setSelected(current=>{
   const next=new Map(current)
   records.forEach(record=>selectedState?next.set(record._id,record):next.delete(record._id))
   return next
  })
 }
 const fetchIds=async(printStatus:PrintStatus)=>{
  const query=new URLSearchParams({status:printStatus,idsOnly:'true',sort})
  if(search.trim())query.set('search',search.trim())
  if(from)query.set('from',from)
  if(to)query.set('to',to)
  if(orderStatus)query.set('orderStatus',orderStatus)
  return api<{orderIds:string[];total:number}>(`/api/admin/shipping-labels?${query}`)
 }
 const fetchRecords=async(orderIds:string[],resolveMissingCourier=false)=>{
  if(!orderIds.length)return[]
  const data=await api<{items:ShippingLabelRecord[]}>('/api/admin/shipping-labels/selected',{method:'POST',body:JSON.stringify({orderIds})})
  if(!resolveMissingCourier)return data.items
  const missingCourier=data.items.filter(record=>!hasSavedCourier(record))
  if(!missingCourier.length)return data.items
  const fullOrders:ShippingLabelOrder[]=[]
  for(let offset=0;offset<missingCourier.length;offset+=20){
   const batch=missingCourier.slice(offset,offset+20)
   fullOrders.push(...await Promise.all(batch.map(record=>api<ShippingLabelOrder>(`/api/admin/orders/${encodeURIComponent(record.orderNumber||record._id)}`))))
  }
  const detailsById=new Map(missingCourier.map((record,index)=>[record._id,fullOrders[index]]))
  return data.items.map(record=>{
   const detail=detailsById.get(record._id)
   if(!detail)return record
   const savedValue=(current?:string,fallback?:string)=>current?.trim()?current:fallback||''
   return{
    ...record,
    deliveryPartner:savedValue(record.deliveryPartner,detail.deliveryPartner),
    courierName:savedValue(record.courierName,detail.courierName),
    shippingSnapshot:{...record.shippingSnapshot,deliveryPartner:savedValue(record.shippingSnapshot?.deliveryPartner,detail.shippingSnapshot?.deliveryPartner)}
   }
  })
 }
 const selectFiltered=async(printStatus:PrintStatus)=>{
  setBusy(true);setError('')
  try{
   const {orderIds,total}=await fetchIds(printStatus)
   if(total>5000)throw new Error('Select up to 5,000 filtered labels at a time.')
   const records=await fetchRecords(orderIds)
   updateSelection(records,true)
   notify('success',`${records.length} ${printStatus==='not_printed'?'unprinted ':''}shipping label${records.length===1?'':'s'} selected.`)
  }catch(reason){notify('error',reason instanceof Error?reason.message:'Unable to select filtered shipping labels.')}
  finally{setBusy(false)}
 }
 const clearFilters=()=>{
  setSearch('');setFrom('');setTo('');setOrderStatus('');setSort('newest');setPage(1)
 }
 const reload=()=>{void load()}
 const openPreview=async(records:ShippingLabelRecord[])=>{
  setBusy(true);setError('')
  try{setPreviewOrders(await fetchRecords(records.map(record=>record._id),true))}
  catch(reason){notify('error',reason instanceof Error?reason.message:'Unable to refresh selected orders.')}
  finally{setBusy(false);setMenuOrderId('')}
 }
 const startPrint=async(records:ShippingLabelRecord[],allowReprint=false)=>{
  if(!records.length){notify('info','No unprinted selected labels remain.');return}
  setBusy(true);setError('')
  try{
   const fresh=await fetchRecords(records.map(record=>record._id),true)
   updateSelection(fresh,true)
   if(!allowReprint&&fresh.some(record=>record.shippingLabelPrintCount>0)){
    setReprintOrders(fresh)
    setReprintWarning(true)
    return
   }
   setPreviewOrders(fresh)
  }catch(reason){notify('error',reason instanceof Error?reason.message:'Unable to refresh selected orders.')}
  finally{setBusy(false)}
 }
 const handlePrintDialogClosed=(printedOrders:ShippingLabelOrder[])=>{
  const typedOrders=printedOrders as ShippingLabelRecord[]
  const batchId=crypto.randomUUID()
  try{sessionStorage.setItem(PENDING_PRINT_KEY,JSON.stringify({batchId,orderIds:typedOrders.map(order=>order._id)}))}
  catch{notify('warning','The print confirmation could not be saved for recovery after a page refresh. Keep this page open to confirm the print result.')}
  setPreviewOrders([])
  setPendingPrint({batchId,orders:typedOrders})
  setPartialSelection(new Set())
  setPartialMode(false)
  setConfirmOpen(true)
 }
 const onPrintClick=()=>{
  void startPrint(selectedOrders)
 }
 const confirmPrint=async(orderIds:string[],action:'print'|'manual_confirmation',batchId:string)=>{
  if(!orderIds.length)return
  setBusy(true);setError('')
  try{
   const data=await api<{confirmed:PrintEvent[];alreadyConfirmed:string[]}>('/api/admin/shipping-labels/confirm',{method:'POST',body:JSON.stringify({orderIds,batchId,action})})
   const changed=data.confirmed.length
   if(changed)notify('success',`${changed} shipping label${changed===1?'':'s'} confirmed as printed.`,'Successfully printed')
   else notify('info','Those print confirmations were already recorded.')
   setSelected(current=>{const next=new Map(current);orderIds.forEach(id=>next.delete(id));return next})
   if(action==='manual_confirmation'){setManualTarget(null);setManualBatchId('');sessionStorage.removeItem(PENDING_MANUAL_KEY)}
   else{setConfirmOpen(false);setPendingPrint(null);setPartialMode(false);setPartialSelection(new Set());sessionStorage.removeItem(PENDING_PRINT_KEY)}
   await load()
  }catch(reason){notify('error',reason instanceof Error?reason.message:'Unable to save print confirmation. Retry safely; duplicate confirmations are prevented.')}
  finally{setBusy(false)}
 }
 const confirmAllPrinted=()=>{if(pendingPrint)void confirmPrint(pendingPrint.orders.map(order=>order._id),'print',pendingPrint.batchId)}
 const confirmPartialPrinted=()=>{if(pendingPrint&&partialSelection.size)void confirmPrint(pendingPrint.orders.filter(order=>partialSelection.has(order._id)).map(order=>order._id),'print',pendingPrint.batchId)}
 const showHistory=async(record:ShippingLabelRecord)=>{
  setHistoryTarget(record);setHistory([]);setHistoryLoading(true);setMenuOrderId('')
  try{const data=await api<{events:PrintEvent[]}>(`/api/admin/shipping-labels/${encodeURIComponent(record._id)}/history`);setHistory(data.events)}
  catch(reason){notify('error',reason instanceof Error?reason.message:'Unable to load print history.')}
  finally{setHistoryLoading(false)}
 }
 const markAsPrinted=(record:ShippingLabelRecord)=>{
  const batchId=crypto.randomUUID()
  try{sessionStorage.setItem(PENDING_MANUAL_KEY,JSON.stringify({batchId,orderId:record._id}))}
  catch{notify('warning','The manual confirmation cannot be saved for recovery after a page refresh. Keep this page open to confirm it.')}
  setManualTarget(record);setManualBatchId(batchId);setMenuOrderId('')
 }
 const statusTabs:Array<{value:PrintStatus|'all';label:string;count:number}>=[
  {value:'all',label:'All Labels',count:result.counts.all},
  {value:'not_printed',label:'Not Printed',count:result.counts.not_printed},
  {value:'printed',label:'Printed',count:result.counts.printed},
  {value:'reprinted',label:'Reprinted',count:result.counts.reprinted}
 ]
 const orderKey=(record:ShippingLabelRecord)=>getOrderDisplayNumber(record)
 const hasFilters=Boolean(search||from||to||orderStatus||sort!=='newest')
 const emptyMessage=search||from||to||orderStatus?'No shipping labels match your filters.':status==='not_printed'?'All shipping labels are up to date.':status==='printed'?'No printed shipping labels yet.':'No shipping labels found.'

 return <section className="shipping-manager">
  <header className="shipping-manager-heading"><div><h2>Shipping Labels</h2><p>Manage, print and track parcel shipping labels.</p></div><button type="button" className="shipping-manager-refresh" disabled={loading||busy} onClick={reload}><RefreshCw aria-hidden="true"/>Refresh</button></header>
  <nav className="shipping-status-tabs" aria-label="Shipping label print status">{statusTabs.map(tab=><button type="button" key={tab.value} className={status===tab.value?'active':''} aria-pressed={status===tab.value} onClick={()=>{setStatus(tab.value as PrintStatus);setPage(1)}}>{tab.label}<span>{tab.count}</span></button>)}</nav>
  <div className="shipping-manager-filters">
   <label className="shipping-manager-search"><Search aria-hidden="true"/><input value={search} onChange={event=>{setSearch(event.target.value);setPage(1)}} placeholder="Search order, customer, mobile or PIN" aria-label="Search shipping labels"/></label>
   <AdminFilterDatePicker className="shipping-manager-date" value={from} label="From date" maxDate={to||undefined} onChange={value=>{setFrom(value);if(to&&value>to)setTo('');setPage(1)}}/>
   <AdminFilterDatePicker className="shipping-manager-date" value={to} label="To date" minDate={from||undefined} onChange={value=>{setTo(value);setPage(1)}}/>
   <AdminFilterDropdown className="shipping-manager-select" ariaLabel="Order status" value={orderStatus} options={[{value:'',label:'All order statuses'},...ORDER_STATUSES.map(value=>({value:value.toLowerCase(),label:value}))]} onChange={value=>{setOrderStatus(value);setPage(1)}} icon={<PackageCheck aria-hidden="true"/>}/>
   <AdminFilterDropdown className="shipping-manager-select" ariaLabel="Sort order" value={sort} options={[{value:'newest',label:'Newest first'},{value:'oldest',label:'Oldest first'}]} onChange={value=>{setSort(value as 'newest'|'oldest');setPage(1)}} icon={<Clock3 aria-hidden="true"/>}/>
   <button type="button" className="shipping-manager-reset" disabled={!hasFilters} onClick={clearFilters}><FilterX aria-hidden="true"/>Reset Filters</button>
  </div>
  {error&&<div className="shipping-manager-error" role="alert"><CircleAlert aria-hidden="true"/><span>{error}</span></div>}
  <div className="shipping-selection-toolbar" aria-label="Shipping label selection and print controls">
   <div className="shipping-selection-summary" aria-live="polite">
    <div className="shipping-selection-metric"><span>Selected Orders</span><strong>{selected.size}</strong></div>
    <div className="shipping-selection-metric"><span>Required A4 Sheets</span><strong>{selectedSheetCount}</strong></div>
   </div>
   <div className="shipping-selection-actions">
    <span className="shipping-selection-hint">{selected.size?'Selections are kept when changing pages and filters.':'Select orders to enable printing.'}</span>
    <div className="shipping-selection-buttons"><button type="button" disabled={busy} onClick={()=>void selectFiltered(status)}>Select All Filtered Orders</button><button type="button" disabled={busy} onClick={()=>void selectFiltered('not_printed')}>Select Unprinted</button><button type="button" disabled={!selected.size} onClick={()=>setSelected(new Map())}>Clear Selection</button><button type="button" className="primary" disabled={busy||!selected.size} onClick={onPrintClick}><Printer aria-hidden="true"/>Print Labels</button></div>
   </div>
  </div>
  <div className="shipping-manager-table-scroll"><table className="shipping-manager-table"><thead><tr>
   <th className="shipping-manager-checkbox"><input ref={headerCheckboxRef} type="checkbox" aria-label="Select all eligible labels on this page" checked={allPageSelected} onChange={()=>updateSelection(result.items,!allPageSelected)} disabled={!result.items.length||loading||busy}/></th>
   <th>Order ID</th><th>Customer</th><th>PIN Code</th><th>Order Date</th><th>Print Status</th><th>Last Printed</th><th>Print Count</th><th>Actions</th>
  </tr></thead><tbody>
   {loading?<tr><td className="shipping-manager-empty" colSpan={9}><span className="shipping-manager-loading"/>Loading shipping labels…</td></tr>:result.items.length===0?<tr><td className="shipping-manager-empty" colSpan={9}>{emptyMessage}</td></tr>:result.items.map(record=>{
    const count=Math.max(0,Number(record.shippingLabelPrintCount)||0)
    const recordStatus=printStatus(count)
    const isSelected=selected.has(record._id)
    return <tr key={record._id} className={isSelected?'is-selected':''}>
     <td className="shipping-manager-checkbox"><input type="checkbox" aria-label={`Select order ${orderKey(record)}`} checked={isSelected} disabled={busy} onChange={()=>updateSelection([record],!isSelected)}/></td>
     <td><strong className="shipping-manager-order-id">{orderKey(record)}</strong></td>
     <td><div className="shipping-manager-customer"><strong>{record.customer.name||'Name missing'}</strong><small>{record.customer.phone||'Mobile missing'}</small></div></td>
     <td>{record.customer.pin||'—'}</td><td>{formattedDate(record.createdAt)}</td>
     <td><span className={`shipping-print-status is-${recordStatus}`}>{statusLabel(recordStatus)}</span></td>
     <td>{formattedDate(record.shippingLabelLastPrintedAt)}</td><td className="shipping-manager-count">{count}</td>
     <td><div className="shipping-manager-row-actions" ref={menuOrderId===record._id?menuRef:null}>
      <button type="button" aria-label={`Actions for order ${orderKey(record)}`} aria-expanded={menuOrderId===record._id} onClick={()=>setMenuOrderId(current=>current===record._id?'':record._id)}><MoreHorizontal aria-hidden="true"/></button>
      {menuOrderId===record._id&&<div className="shipping-manager-action-menu">
       <button type="button" onClick={()=>void openPreview([record])}><Eye aria-hidden="true"/>Preview Label</button>
       <button type="button" onClick={()=>{setMenuOrderId('');void startPrint([record])}}><Printer aria-hidden="true"/>{count?'Reprint Label':'Print Label'}</button>
       {!count&&<button type="button" onClick={()=>markAsPrinted(record)}><Check aria-hidden="true"/>Mark as Printed</button>}
       {count>0&&<button type="button" onClick={()=>void showHistory(record)}><Clock3 aria-hidden="true"/>View Print History</button>}
      </div>}
     </div></td>
    </tr>
   })}
  </tbody></table></div>
  <div className="shipping-manager-pagination"><span>Showing {result.total?((result.page-1)*result.pageSize)+1:0}–{Math.min(result.page*result.pageSize,result.total)} of {result.total} labels</span><div><button type="button" aria-label="Previous page" disabled={page<=1||loading} onClick={()=>setPage(value=>Math.max(1,value-1))}><ChevronLeft/></button><span>Page {page} of {result.totalPages}</span><button type="button" aria-label="Next page" disabled={page>=result.totalPages||loading} onClick={()=>setPage(value=>Math.min(result.totalPages,value+1))}><ChevronRight/></button></div></div>
  <ShippingLabelPreview open={previewOrders.length>0} orders={previewOrders} sender={sender} labelsPerPage={labelsPerSheet} onLabelsPerPageChange={setLabelsPerSheet} onClose={()=>setPreviewOrders([])} onPrintDialogClosed={handlePrintDialogClosed} onInvalidRemoved={valid=>{const validRecords=valid as ShippingLabelRecord[];const validIds=new Set(validRecords.map(record=>record._id));setSelected(current=>new Map(Array.from(current).filter(([id])=>validIds.has(id))));setPreviewOrders(validRecords)}}/>
  {reprintWarning&&<div className="shipping-manager-modal-backdrop"><section className="shipping-manager-modal" role="dialog" aria-modal="true" aria-labelledby="shipping-reprint-title"><h2 id="shipping-reprint-title">Already printed labels</h2><p>{reprintOrders.filter(order=>order.shippingLabelPrintCount>0).length} of the selected shipping labels have already been printed. Do you want to print them again?</p><div><button type="button" onClick={()=>setReprintWarning(false)}>Cancel</button><button type="button" className="primary" onClick={()=>{setReprintWarning(false);void startPrint(reprintOrders.filter(order=>order.shippingLabelPrintCount===0))}}>Print Unprinted Only</button><button type="button" className="primary" onClick={()=>{setReprintWarning(false);void startPrint(reprintOrders,true)}}>Reprint All Selected</button></div></section></div>}
  {confirmOpen&&pendingPrint&&<div className="shipping-manager-modal-backdrop"><section className="shipping-manager-modal shipping-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="shipping-confirm-title">
   <h2 id="shipping-confirm-title">Confirm Printing</h2><p>Were all selected shipping labels printed successfully?</p>
   {partialMode&&<div className="shipping-partial-list" aria-label="Select successfully printed labels">{pendingPrint.orders.map(record=><label key={record._id}><input type="checkbox" checked={partialSelection.has(record._id)} onChange={()=>setPartialSelection(current=>{const next=new Set(current);if(next.has(record._id))next.delete(record._id);else next.add(record._id);return next})}/><span>{orderKey(record)} · {record.customer.name}</span></label>)}</div>}
   {error&&<div className="shipping-manager-error" role="alert"><CircleAlert aria-hidden="true"/><span>{error}</span></div>}
   <div><button type="button" disabled={busy} onClick={()=>{setConfirmOpen(false);setPendingPrint(null);setPartialMode(false);setPartialSelection(new Set());sessionStorage.removeItem(PENDING_PRINT_KEY);setError('')}}>Not Printed</button>{partialMode?<><button type="button" className="primary" disabled={busy||!partialSelection.size} onClick={confirmPartialPrinted}>{busy?'Saving…':'Confirm Selected'}</button><button type="button" disabled={busy} onClick={()=>{setPartialMode(false);setPartialSelection(new Set())}}>Back</button></>:<><button type="button" className="primary" disabled={busy} onClick={confirmAllPrinted}>{busy?'Saving…':'Confirm Printed'}</button><button type="button" disabled={busy} onClick={()=>{setPartialMode(true);setPartialSelection(new Set())}}>Partial Printing</button></>}</div>
  </section></div>}
  {manualTarget&&<div className="shipping-manager-modal-backdrop"><section className="shipping-manager-modal" role="dialog" aria-modal="true" aria-labelledby="shipping-manual-title"><h2 id="shipping-manual-title">Mark as Printed?</h2><p>Confirm that the label for <strong>{orderKey(manualTarget)}</strong> was printed. This manual action will be saved in print history.</p>{error&&<div className="shipping-manager-error" role="alert"><CircleAlert aria-hidden="true"/><span>{error}</span></div>}<div><button type="button" disabled={busy} onClick={()=>{setManualTarget(null);setManualBatchId('');sessionStorage.removeItem(PENDING_MANUAL_KEY)}}>Cancel</button><button type="button" className="primary" disabled={busy} onClick={()=>void confirmPrint([manualTarget._id],'manual_confirmation',manualBatchId)}>{busy?'Saving…':'Confirm Printed'}</button></div></section></div>}
  {historyTarget&&<div className="shipping-manager-modal-backdrop"><section className="shipping-manager-modal shipping-history-modal" role="dialog" aria-modal="true" aria-labelledby="shipping-history-title"><h2 id="shipping-history-title">Print History</h2><p><strong>{orderKey(historyTarget)}</strong> · {historyTarget.shippingLabelPrintCount} confirmed print{historyTarget.shippingLabelPrintCount===1?'':'s'}</p><dl><div><dt>First printed</dt><dd>{formattedDate(historyTarget.shippingLabelFirstPrintedAt)}</dd></div><div><dt>Last printed</dt><dd>{formattedDate(historyTarget.shippingLabelLastPrintedAt)}</dd></div><div><dt>Last printed by</dt><dd>{historyTarget.shippingLabelLastPrintedBy||'—'}</dd></div></dl>{historyLoading?<p>Loading print history…</p>:history.length?<ol>{history.map(event=><li key={event.id}><strong>{event.action==='manual_confirmation'?'Manual confirmation':event.action==='reprint'?'Reprint':'Print'}</strong><span>{formattedDate(event.printedAt)} · {event.printedBy}</span></li>)}</ol>:<p>No print history was recorded.</p>}<div><button type="button" onClick={()=>setHistoryTarget(null)}>Close</button></div></section></div>}
 </section>
}

export default ShippingLabelsManager
