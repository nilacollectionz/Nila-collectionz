/* eslint-disable react-refresh/only-export-components */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { renderToStaticMarkup } from 'react-dom/server'
import { Download, Printer, X } from 'lucide-react'
import './shipping-labels.css'

export type ShippingLabelOrder = {
 _id: string
 orderNumber: string
 orderStatus?: string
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

export function validateShippingLabel(order: ShippingLabelOrder, sender: SenderAddress): string[] {
 const issues: string[] = []
 const key = order.orderNumber || order._id
 if (!key?.trim()) issues.push('Shipping label cannot be generated because the order number is missing.')
 if (!order.customer?.name?.trim()) issues.push(`Shipping label cannot be generated for Order ${key} because the customer name is missing.`)
 const recipientAddress = [order.customer?.address, order.customer?.landmark, order.customer?.city, order.customer?.district, order.customer?.state].some(value => value?.trim())
 if (!recipientAddress) issues.push(`Shipping label cannot be generated for Order ${key} because the delivery address is missing.`)
 if (!/^[1-9]\d{5}$/.test(String(order.customer?.pin || '').trim())) issues.push(`Shipping label cannot be generated for Order ${key} because the delivery PIN code is missing or invalid.`)
 if (!String(order.customer?.phone || '').replace(/\D/g, '').trim()) issues.push(`Shipping label cannot be generated for Order ${key} because the customer mobile number is missing.`)
 if (!sender.name?.trim() || !sender.address?.trim()) issues.push(`Shipping label cannot be generated for Order ${key} because the configured sender address is missing.`)
 return issues
}

export function senderFromSettings(settings: any): SenderAddress {
 const name = String(settings?.storeName || '').trim() || DEFAULT_SENDER.name
 const address = String(settings?.address || '').trim()
 const phone = String(settings?.whatsappNumber || '').trim()
 return { name, address: address || DEFAULT_SENDER.address, phone }
}

export function shippingLabelPages(orders: ShippingLabelOrder[]): ShippingLabelOrder[][] {
 const pages: ShippingLabelOrder[][] = []
 for (let index = 0; index < orders.length; index += LABELS_PER_PAGE) pages.push(orders.slice(index, index + LABELS_PER_PAGE))
 return pages
}

export function shippingAddressText(order: ShippingLabelOrder) {
 const customer = order.customer || {}
 const street = [customer.address, customer.landmark].filter(value => value?.trim()).join(', ')
 const locality = [customer.city, customer.district, customer.state].filter((value, index, values) => value?.trim() && values.indexOf(value) === index).join(', ')
 return { name: customer.name || '', street, locality, pin: customer.pin || '', phone: customer.phone || '' }
}

function PackageIcon() {
 return <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 10.2 16 4l12 6.2v12L16 28 4 22.2zM4.4 10.4 16 16.5l11.6-6.1M16 16.5V28M10 7.1l12 6.2v4.1"/></svg>
}

function AddressIcon() {
 return <svg viewBox="0 0 20 24" aria-hidden="true"><path d="M10 22s7-7.2 7-13A7 7 0 1 0 3 9c0 5.8 7 13 7 13Z"/><circle cx="10" cy="9" r="2.4"/></svg>
}

function PinIcon() {
 return <svg viewBox="0 0 22 18" aria-hidden="true"><rect x="1.5" y="2" width="19" height="14" rx="1.5"/><path d="m2.5 3 8.5 7 8.5-7"/></svg>
}

function PhoneIcon() {
 return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.2 2.2 8 6.3 6.4 8.1a12 12 0 0 0 5.5 5.5l1.8-1.6 4.1 2.8-.7 3c-.2.7-.9 1.1-1.6 1A17.5 17.5 0 0 1 1.2 4.5c-.1-.7.3-1.4 1-1.6z"/></svg>
}

function ShippingLabel({ order, sender }: { order: ShippingLabelOrder; sender: SenderAddress }) {
 const recipient = shippingAddressText(order)
 return <article className="shipping-label">
  <header className="shipping-label-order">
   <span className="shipping-label-package"><PackageIcon/></span>
   <strong>ORDER NO: {order.orderNumber || order._id}</strong>
  </header>
  <div className="shipping-label-addresses">
   <section className="shipping-label-from">
    <h3>FROM:</h3>
    <strong className="shipping-label-sender-name">{sender.name}</strong>
    <div className="shipping-label-sender-address">{sender.address.split('\n').filter(Boolean).map((line, index) => <span key={index}>{line}</span>)}</div>
    {sender.phone && <strong className="shipping-label-sender-phone">Mobile: {sender.phone}</strong>}
   </section>
   <section className="shipping-label-to">
    <h3>TO:</h3>
    <strong className="shipping-label-recipient-name">{recipient.name}</strong>
    <div className="shipping-label-address-line"><AddressIcon/><span>{[recipient.street, recipient.locality].filter(Boolean).join(', ')}</span></div>
    <div className="shipping-label-detail-line"><PinIcon/><strong>PIN: {recipient.pin}</strong></div>
    <div className="shipping-label-detail-line"><PhoneIcon/><strong>Mobile: {recipient.phone}</strong></div>
   </section>
  </div>
 </article>
}

export function ShippingLabelSheet({ orders, sender }: { orders: ShippingLabelOrder[]; sender: SenderAddress }) {
 return <div className="shipping-sheet">{orders.map(order => <ShippingLabel key={order._id || order.orderNumber} order={order} sender={sender}/>)}</div>
}

const PRINT_STYLES = `
@page{size:A4 portrait;margin:8mm}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#000;font-family:"Times New Roman",Times,serif}
.shipping-sheet{width:194mm;height:281mm;display:flex;flex-direction:column;gap:4mm;box-sizing:border-box;background:#fff}
.shipping-sheet:not(:last-child){break-after:page;page-break-after:always}
.shipping-label{width:100%;height:53mm;flex:0 0 53mm;box-sizing:border-box;border:1pt solid #000;border-radius:2mm;padding:3mm;background:#fff;color:#000;font-family:"Times New Roman",Times,serif;break-inside:avoid;page-break-inside:avoid}
.shipping-label-order{height:9mm;display:flex;align-items:center;gap:3mm;border-bottom:.25mm solid #000}
.shipping-label-package{width:8mm;height:8mm;display:grid;place-items:center;flex:0 0 8mm;border-right:.25mm solid #000;padding-right:2mm}
.shipping-label-package svg{width:6mm;height:6mm;fill:none;stroke:#000;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.shipping-label-order strong{font-size:12pt;font-weight:700;line-height:1.05}
.shipping-label-addresses{height:calc(100% - 9mm);display:grid;grid-template-columns:45% 55%;align-items:start}
.shipping-label-addresses section{min-width:0;padding:1.5mm 2mm 0 0}
.shipping-label-addresses section+section{height:100%;border-left:.25mm solid #000;padding:1.5mm 0 0 2mm}
.shipping-label-addresses h3{display:inline-block;margin:0 0 1mm;padding:.6mm 2mm;background:#000;color:#fff;font-size:10pt;line-height:1.05;font-weight:700;text-transform:uppercase}
.shipping-label-sender-name,.shipping-label-recipient-name{display:block;font-size:12pt;line-height:1.05;overflow-wrap:anywhere}
.shipping-label-sender-address{display:flex;flex-direction:column;margin-top:1mm;font-size:10.5pt;line-height:1.12;overflow-wrap:anywhere}
.shipping-label-sender-phone{display:block;margin-top:1mm;font-size:10.5pt;line-height:1.05}
.shipping-label-address-line{display:flex;align-items:flex-start;gap:1.5mm;margin-top:1mm;font-size:10.5pt;line-height:1.12;overflow-wrap:anywhere}
.shipping-label-address-line svg{width:4mm;height:5mm;flex:0 0 4mm;margin-top:.3mm;fill:none;stroke:#000;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.shipping-label-address-line span{min-width:0}
.shipping-label-detail-line{display:flex;align-items:center;gap:1.5mm;margin-top:1.2mm;font-size:11pt;line-height:1.05;overflow-wrap:anywhere}
.shipping-label-detail-line svg{width:4mm;height:4mm;flex:0 0 4mm;fill:none;stroke:#000;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
@media print{html,body{margin:0!important;padding:0!important}.shipping-label{print-color-adjust:exact;-webkit-print-color-adjust:exact}.no-print{display:none!important}}
`

export function openShippingLabelPreviewPrint(orders: ShippingLabelOrder[], sender: SenderAddress, onPrintDialogClosed?: () => void) {
 const pages = shippingLabelPages(orders)
 const markup = pages.map(page => renderToStaticMarkup(<ShippingLabelSheet orders={page} sender={sender}/>)).join('')
 const printWindow = window.open('', '_blank', 'width=980,height=760')
 if (!printWindow) throw new Error('Allow pop-ups to print shipping labels.')
 printWindow.document.open()
 printWindow.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Shipping Labels</title><style>${PRINT_STYLES}</style></head><body>${markup}</body></html>`)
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

export async function downloadShippingLabelsPdf(orders: ShippingLabelOrder[], sender: SenderAddress) {
 const { jsPDF } = await import('jspdf')
 const pages = shippingLabelPages(orders)
 const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
 const renderRoot = document.createElement('div')
 renderRoot.setAttribute('aria-hidden', 'true')
 renderRoot.style.cssText = 'position:fixed;left:-10000px;top:0;width:194mm;background:#fff;z-index:-1'
 const style = document.createElement('style')
 style.textContent = PRINT_STYLES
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
  const content = label.querySelector('.shipping-label-addresses')
  if (!content) continue
  const maxBottom = bounds.bottom - 11
  const maxRight = bounds.right - 11
  for (const element of content.querySelectorAll<HTMLElement>('*')) {
   if (element.tagName === 'SECTION') continue
   const rect = element.getBoundingClientRect()
   if (rect.bottom > maxBottom || rect.right > maxRight) {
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
 onClose,
 onInvalidRemoved,
 onPrintDialogClosed
}: {
 open: boolean
 orders: ShippingLabelOrder[]
 sender: SenderAddress
 onClose: () => void
 onInvalidRemoved: (orders: ShippingLabelOrder[]) => void
 onPrintDialogClosed?: (orders: ShippingLabelOrder[]) => void
}) {
 const previewRef = useRef<HTMLDivElement>(null)
 const [overflowingOrders, setOverflowingOrders] = useState<string[]>([])
 const pages = shippingLabelPages(orders)
 const invalid = orders.flatMap(order => validateShippingLabel(order, sender).map(message => ({ order, message })))
 useEffect(() => {
  if (!open || !previewRef.current) return
  let frame = 0
  const check = () => {
   if (previewRef.current) setOverflowingOrders(findOverflowingOrders(previewRef.current))
  }
  frame = window.requestAnimationFrame(check)
  return () => window.cancelAnimationFrame(frame)
 }, [open, orders, sender])
 if (!open) return null
 const print = () => {
  if (invalid.length || overflowingOrders.length) return
  try { openShippingLabelPreviewPrint(orders, sender,()=>onPrintDialogClosed?.(orders)) } catch (error) { window.alert(error instanceof Error ? error.message : 'Unable to open the print window.') }
 }
 const download = () => {
  if (invalid.length || overflowingOrders.length) return
  void downloadShippingLabelsPdf(orders, sender).catch(error => window.alert(error instanceof Error ? error.message : 'Unable to download the PDF.'))
 }
 return createPortal(<div className="shipping-preview-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
  <section className="shipping-preview-modal" role="dialog" aria-modal="true" aria-labelledby="shipping-preview-title">
   <header className="shipping-preview-header no-print"><div><h2 id="shipping-preview-title">Shipping Labels</h2><p>{orders.length} selected order{orders.length === 1 ? '' : 's'} · {pages.length} sheet{pages.length === 1 ? '' : 's'}</p></div><button type="button" aria-label="Close shipping label preview" onClick={onClose}><X/></button></header>
   <div className="shipping-preview-scroll" ref={previewRef} aria-label="A4 shipping label pages">{pages.map((page, index) => <div className="shipping-preview-page-wrap" key={index}><div className="shipping-preview-sheet-heading no-print"><strong>Sheet {index + 1} of {pages.length}</strong><span>A4 · Portrait</span></div><ShippingLabelSheet orders={page} sender={sender}/></div>)}</div>
   {(invalid.length > 0 || overflowingOrders.length > 0) && <div className="shipping-preview-validation no-print" role="alert">
    {invalid.length > 0 && <><strong>Shipping label data needs attention</strong>{invalid.map((item, index) => <p key={`${item.order._id}-${index}`}>{item.message}</p>)}<button type="button" onClick={() => onInvalidRemoved(orders.filter(order => validateShippingLabel(order, sender).length === 0))}>Remove invalid orders</button></>}
    {overflowingOrders.length > 0 && <><strong>Address content exceeds the label area</strong><p>Review these orders before printing: {overflowingOrders.join(', ')}.</p></>}
   </div>}
   {invalid.length > 0 && <div className="shipping-preview-specs no-print"><span><strong>Orders:</strong> {orders.length}</span><span><strong>Sheets:</strong> {pages.length}</span><span><strong>Labels per sheet:</strong> 5</span></div>}
   <footer className="shipping-preview-footer no-print"><button type="button" className="shipping-preview-secondary" onClick={onClose}>Close</button><button type="button" className="shipping-preview-primary" disabled={invalid.length > 0 || overflowingOrders.length > 0} onClick={print}><Printer/>Print Labels</button><button type="button" className="shipping-preview-secondary" disabled={invalid.length > 0 || overflowingOrders.length > 0} onClick={download}><Download/>Download PDF</button></footer>
  </section>
 </div>, document.body)
}
