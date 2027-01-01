/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { renderToStaticMarkup } from 'react-dom/server'
import { Download, Printer, X } from 'lucide-react'
import { getOrderDisplayNumber } from './order-numbers'
import './shipping-labels.css'
import printStyles from './shipping-labels.css?inline'

export type ShippingLabelOrder = {
 _id: string
 orderNumber: string
 displayOrderNumber?: string
 orderStatus?: string
 deliveryPartner?: string
 courierName?: string
 shippingSnapshot?: { deliveryPartner?: string }
 customer?: {
  name?: string
  phone?: string
  address?: string
  landmark?: string
  city?: string
  district?: string
  state?: string
  pin?: string
 }
}

export type SenderAddress = {
 name: string
 address: string
 phone?: string
}

export const DEFAULT_SENDER: SenderAddress = {
 name: 'Nila Collectionz',
 address: 'M. Vellalapatti,\nManapacheri Post,\nMelur Taluk,\nMadurai – 625103,\nTamil Nadu, India.',
 phone: ''
}

export const LABELS_PER_PAGE = 5
const COURIER_NOT_ASSIGNED = 'Courier Not Assigned'
const SHIPPING_SHEET_HEIGHT_MM = 281
const SHIPPING_LABEL_GAP_MM = 4
const SHIPPING_LABEL_MIN_HEIGHT_MM = 53

export function validateShippingLabel(order: ShippingLabelOrder, sender: SenderAddress): string[] {
 const issues: string[] = []
 const key = getOrderDisplayNumber(order)
 if (!key?.trim()) issues.push('Shipping label cannot be generated because the order number is missing.')
 if (!order.customer?.name?.trim()) issues.push(`Shipping label cannot be generated for Order ${key} because the customer name is missing.`)
 const recipientAddress = [order.customer?.address, order.customer?.landmark, order.customer?.city, order.customer?.district, order.customer?.state].some(value => value?.trim())
 if (!recipientAddress) issues.push(`Shipping label cannot be generated for Order ${key} because the delivery address is missing.`)
 if (!/^[1-9]\d{5}$/.test(String(order.customer?.pin || '').trim())) issues.push(`Shipping label cannot be generated for Order ${key} because the delivery PIN code is missing or invalid.`)
 if (!String(order.customer?.phone || '').replace(/\D/g, '').trim()) issues.push(`Shipping label cannot be generated for Order ${key} because the customer mobile number is missing.`)
 if (!sender.name?.trim() || !sender.address?.trim()) issues.push(`Shipping label cannot be generated for Order ${key} because the configured sender address is missing.`)
 if (shippingLabelHeightMm(order, sender) > SHIPPING_SHEET_HEIGHT_MM) issues.push(`Shipping label cannot be generated for Order ${key} because the address content exceeds one A4 sheet.`)
 return issues
}

export function senderFromSettings(settings: any): SenderAddress {
 const name = String(settings?.storeName || '').trim() || DEFAULT_SENDER.name
 const address = String(settings?.address || '').trim()
 const phone = String(settings?.whatsappNumber || '').trim()
 return { name, address: address || DEFAULT_SENDER.address, phone }
}

function wrappedAddressLines(value: string) {
 const trimmed = value.trim()
 return trimmed ? Math.max(1, Math.ceil(trimmed.length / 42)) : 0
}

export function shippingLabelHeightMm(order: ShippingLabelOrder, sender: SenderAddress) {
 const customer = order.customer || {}
 const senderRows = 2
  + sender.address.split('\n').reduce((total, line) => total + wrappedAddressLines(line), 0)
  + (sender.phone ? wrappedAddressLines(sender.phone) : 0)
 const recipientRows = 4
  + wrappedAddressLines(customer.name || '')
  + [customer.address, customer.landmark, customer.city, customer.district, customer.state].reduce((total, line) => total + wrappedAddressLines(line || ''), 0)
  + wrappedAddressLines(customer.phone || '')
 const rows = Math.max(senderRows, recipientRows)
 return Math.max(SHIPPING_LABEL_MIN_HEIGHT_MM, Math.ceil((29 + rows * 4) * 2) / 2)
}

export function shippingLabelPages(orders: ShippingLabelOrder[], labelsPerPage = LABELS_PER_PAGE, sender: SenderAddress = DEFAULT_SENDER): ShippingLabelOrder[][] {
 const requestedPerPage = Number.isFinite(labelsPerPage) ? Math.floor(labelsPerPage) : LABELS_PER_PAGE
 const perPage = Math.max(1, Math.min(LABELS_PER_PAGE, requestedPerPage))
 const pages: ShippingLabelOrder[][] = []
 let page: ShippingLabelOrder[] = []
 let pageHeight = 0
 for (const order of orders) {
  const labelHeight = shippingLabelHeightMm(order, sender)
  const nextHeight = pageHeight + (page.length ? SHIPPING_LABEL_GAP_MM : 0) + labelHeight
  if (page.length && (page.length >= perPage || nextHeight > SHIPPING_SHEET_HEIGHT_MM)) {
   pages.push(page)
   page = []
   pageHeight = 0
  }
  pageHeight += (page.length ? SHIPPING_LABEL_GAP_MM : 0) + labelHeight
  page.push(order)
 }
 if (page.length) pages.push(page)
 return pages
}

export function shippingAddressText(order: ShippingLabelOrder) {
 const customer = order.customer || {}
 return {
  name: customer.name || '',
  address: customer.address || '',
  landmark: customer.landmark || '',
  city: customer.city || '',
  district: customer.district || '',
  state: customer.state || '',
  pin: customer.pin || '',
  phone: customer.phone || ''
 }
}

function ShippingLabel({ order, sender }: { order: ShippingLabelOrder; sender: SenderAddress }) {
 const recipient = shippingAddressText(order)
 const courier = [order.deliveryPartner, order.shippingSnapshot?.deliveryPartner, order.courierName].find(value => value?.trim())?.trim() || COURIER_NOT_ASSIGNED
 const courierLabel = courier === COURIER_NOT_ASSIGNED ? courier : courier.toUpperCase()
 const orderNumber = getOrderDisplayNumber(order)
 const orderFontSize = Math.max(7, Math.min(15, 15 - Math.max(0, orderNumber.length - 24) * 0.17))
 return <article className="shipping-label" style={{ minHeight: `${shippingLabelHeightMm(order, sender)}mm` }}>
  <header className="shipping-label-header">
   <div className="shipping-label-brand"><strong>NILA COLLECTIONZ</strong><span>PARCEL SHIPPING LABEL</span></div>
   <div className="shipping-label-courier"><div className="shipping-label-courier-box"><span>SHIPPING PARTNER</span><strong>{courierLabel}</strong></div></div>
  </header>
  <div className="shipping-label-order"><strong style={{ fontSize: `${orderFontSize}pt` }}>ORDER NO: {orderNumber}</strong></div>
  <div className="shipping-label-addresses">
   <section className="shipping-label-from">
    <h3>FROM / SENDER</h3>
    <strong className="shipping-label-sender-name">{sender.name}</strong>
    <div className="shipping-label-sender-address">{sender.address.split('\n').map(line => line.trim()).filter(Boolean).map((line, index) => <span key={index}>{line}</span>)}</div>
    {sender.phone && <strong className="shipping-label-sender-phone">Mobile: {sender.phone}</strong>}
   </section>
   <section className="shipping-label-to">
    <h3>TO / RECEIVER</h3>
    <strong className="shipping-label-recipient-name">{recipient.name}</strong>
    <div className="shipping-label-recipient-address">
     {[recipient.address, recipient.landmark, recipient.city, recipient.district, recipient.state].filter(value => value.trim()).map((line, index) => <span key={`${line}-${index}`}>{line}</span>)}
    </div>
    <strong className="shipping-label-recipient-pin">PIN: {recipient.pin}</strong>
    <strong className="shipping-label-recipient-phone">Mobile: {recipient.phone}</strong>
   </section>
  </div>
 </article>
}

export function ShippingLabelSheet({ orders, sender }: { orders: ShippingLabelOrder[]; sender: SenderAddress }) {
 return <div className="shipping-sheet">{orders.map(order => <ShippingLabel key={order._id || order.orderNumber} order={order} sender={sender}/>)}</div>
}

export function openShippingLabelPreviewPrint(orders: ShippingLabelOrder[], sender: SenderAddress, onPrintDialogClosed?: () => void, labelsPerPage = LABELS_PER_PAGE) {
 const pages = shippingLabelPages(orders, labelsPerPage, sender)
 const markup = pages.map(page => renderToStaticMarkup(<ShippingLabelSheet orders={page} sender={sender}/>)).join('')
 const printWindow = window.open('', '_blank', 'width=980,height=760')
 if (!printWindow) throw new Error('Allow pop-ups to print shipping labels.')
 printWindow.document.open()
 printWindow.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Shipping Labels</title><style>${printStyles}</style></head><body>${markup}</body></html>`)
 printWindow.document.close()
 printWindow.focus()
 let handled=false
 printWindow.addEventListener('afterprint',()=>{
  if(handled)return
  handled=true
  onPrintDialogClosed?.()
 })
 window.setTimeout(() => printWindow.print(), 250)
}

export async function downloadShippingLabelsPdf(orders: ShippingLabelOrder[], sender: SenderAddress, labelsPerPage = LABELS_PER_PAGE) {
 const { jsPDF } = await import('jspdf')
 const pages = shippingLabelPages(orders, labelsPerPage, sender)
 const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
 const renderRoot = document.createElement('div')
 renderRoot.setAttribute('aria-hidden', 'true')
 renderRoot.style.cssText = 'position:fixed;left:-10000px;top:0;width:194mm;background:#fff;z-index:-1'
 const style = document.createElement('style')
 style.textContent = printStyles
 renderRoot.append(style)
 document.body.append(renderRoot)
 try {
  await document.fonts.ready
  for (let index = 0; index < pages.length; index++) {
   const pageElement = document.createElement('div')
   pageElement.innerHTML = renderToStaticMarkup(<ShippingLabelSheet orders={pages[index]} sender={sender}/>)
   const sheet = pageElement.firstElementChild
   if (!(sheet instanceof HTMLElement)) throw new Error('Unable to prepare a shipping label sheet.')
   renderRoot.append(sheet)
   if (index > 0) pdf.addPage('a4', 'portrait')
   await new Promise<void>((resolve, reject) => {
    try {
     pdf.html(sheet, {
      x: 8,
      y: 8,
      width: 194,
      windowWidth: 794,
      autoPaging: false,
      html2canvas: { scale: 2, backgroundColor: '#ffffff', useCORS: true },
      callback: () => resolve()
     })
    } catch (error) {
     reject(error)
    }
   })
   sheet.remove()
  }
 } finally {
  renderRoot.remove()
 }
 const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()).replaceAll('/','-')
 pdf.save(`Nila-Collectionz-Shipping-Labels-${date}.pdf`)
}

function findOverflowingOrders(root: HTMLElement): string[] {
 const overflowing = new Set<string>()
 for (const label of root.querySelectorAll<HTMLElement>('.shipping-label')) {
  const bounds = label.getBoundingClientRect()
  const content = label.querySelectorAll<HTMLElement>('.shipping-label-header *, .shipping-label-order *, .shipping-label-addresses *')
  const maxBottom = bounds.bottom - 2
  const maxRight = bounds.right - 2
  for (const element of content) {
   const rect = element.getBoundingClientRect()
   if (rect.bottom > maxBottom || rect.right > maxRight || element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1) {
    const number = label.querySelector('.shipping-label-order strong')?.textContent?.replace(/^ORDER NO:\s*/, '') || 'Unknown order'
    overflowing.add(number)
    break
   }
  }
 }
 return Array.from(overflowing)
}

export function ShippingLabelPreview({
 open,
 orders,
 sender,
 labelsPerPage,
 onLabelsPerPageChange,
 onClose,
 onInvalidRemoved,
 onPrintDialogClosed
}: {
 open: boolean
 orders: ShippingLabelOrder[]
 sender: SenderAddress
 labelsPerPage: number
 onLabelsPerPageChange: (value: number) => void
 onClose: () => void
 onInvalidRemoved: (orders: ShippingLabelOrder[]) => void
 onPrintDialogClosed?: (orders: ShippingLabelOrder[]) => void
}) {
 const previewRef = useRef<HTMLDivElement>(null)
 const onCloseRef = useRef(onClose)
 const [overflowingOrders, setOverflowingOrders] = useState<string[]>([])
 const pages = shippingLabelPages(orders, labelsPerPage, sender)
 const invalid = orders.flatMap(order => validateShippingLabel(order, sender).map(message => ({ order, message })))
 useEffect(() => {
  onCloseRef.current = onClose
 }, [onClose])
 useEffect(() => {
  if (!open) return
  const previousOverflow = document.body.style.overflow
  const closeOnEscape = (event: KeyboardEvent) => {
   if (event.key === 'Escape') onCloseRef.current()
  }
  document.body.style.overflow = 'hidden'
  window.addEventListener('keydown', closeOnEscape)
  return () => {
   document.body.style.overflow = previousOverflow
   window.removeEventListener('keydown', closeOnEscape)
  }
 }, [open])
 useEffect(() => {
  if (!open || !previewRef.current) return
  let frame = 0
  const check = () => {
   if (previewRef.current) setOverflowingOrders(findOverflowingOrders(previewRef.current))
  }
  frame = window.requestAnimationFrame(check)
  return () => window.cancelAnimationFrame(frame)
 }, [open, orders, sender, labelsPerPage])
 if (!open) return null
 const print = () => {
  if (invalid.length || overflowingOrders.length) return
  try { openShippingLabelPreviewPrint(orders, sender,()=>onPrintDialogClosed?.(orders), labelsPerPage) } catch (error) { window.alert(error instanceof Error ? error.message : 'Unable to open the print window.') }
 }
 const download = () => {
  if (invalid.length || overflowingOrders.length) return
  void downloadShippingLabelsPdf(orders, sender, labelsPerPage).catch(error => window.alert(error instanceof Error ? error.message : 'Unable to download the PDF.'))
 }
 return createPortal(<div className="shipping-preview-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
  <section className="shipping-preview-modal" role="dialog" aria-modal="true" aria-labelledby="shipping-preview-title">
   <header className="shipping-preview-header no-print"><div><h2 id="shipping-preview-title">Shipping Labels</h2><p>{orders.length} selected order{orders.length === 1 ? '' : 's'} · {pages.length} sheet{pages.length === 1 ? '' : 's'}</p></div><label className="shipping-preview-per-sheet">Max labels per sheet<select aria-label="Maximum labels per sheet" value={labelsPerPage} onChange={event => onLabelsPerPageChange(Number(event.target.value))}>{Array.from({ length: LABELS_PER_PAGE }, (_, index) => index + 1).map(count => <option key={count} value={count}>{count}</option>)}</select></label><button type="button" aria-label="Close shipping label preview" onClick={onClose}><X/></button></header>
   <div className="shipping-preview-scroll" ref={previewRef} aria-label="A4 shipping label pages">{pages.map((page, index) => <div className="shipping-preview-page-wrap" key={index}><div className="shipping-preview-sheet-heading no-print"><strong>Sheet {index + 1} of {pages.length}</strong><span>A4 · Portrait</span></div><ShippingLabelSheet orders={page} sender={sender}/></div>)}</div>
   {(invalid.length > 0 || overflowingOrders.length > 0) && <div className="shipping-preview-validation no-print" role="alert">
    {invalid.length > 0 && <><strong>Shipping label data needs attention</strong>{invalid.map((item, index) => <p key={`${item.order._id}-${index}`}>{item.message}</p>)}<button type="button" onClick={() => onInvalidRemoved(orders.filter(order => validateShippingLabel(order, sender).length === 0))}>Remove invalid orders</button></>}
    {overflowingOrders.length > 0 && <><strong>Address content exceeds the label area</strong><p>Review these orders before printing: {overflowingOrders.join(', ')}.</p></>}
   </div>}
   <footer className="shipping-preview-footer no-print"><button type="button" className="shipping-preview-secondary" onClick={onClose}>Close</button><button type="button" className="shipping-preview-primary" disabled={invalid.length > 0 || overflowingOrders.length > 0} onClick={print}><Printer/>Print Labels</button><button type="button" className="shipping-preview-secondary" disabled={invalid.length > 0 || overflowingOrders.length > 0} onClick={download}><Download/>Download PDF</button></footer>
  </section>
 </div>, document.body)
}
