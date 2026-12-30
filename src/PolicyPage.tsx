import { Link, useLocation } from 'react-router-dom'
import { ArrowUpRight, MapPin, Mail, MessageCircle, Phone } from 'lucide-react'
import { DEFAULT_POLICY_SUPPORT, POLICY_DEFINITIONS, POLICY_EFFECTIVE_DATE } from './policy-content'
import { PolicyBody } from './PolicyBody'
import './policy-pages.css'

export default function PolicyPage(){
 const {pathname}=useLocation()
 const id=pathname.replace(/^\/+/,'')
 const policy=POLICY_DEFINITIONS.find(definition=>definition.id===id)
 const support=DEFAULT_POLICY_SUPPORT
 const supportPhone=support.supportPhone||''
 const phoneHref=supportPhone.replace(/[^\d+]/g,'')
 const whatsappDigits=support.whatsappNumber.replace(/\D/g,'')
 const email=support.contactEmail
 return <main className="policy-page">
  {policy?<>
   <header className="policy-header">
    <h1>{policy.title}</h1>
    <span className="policy-title-divider" aria-hidden="true"/>
    <p>Last updated <time dateTime={POLICY_EFFECTIVE_DATE}>{new Intl.DateTimeFormat('en-IN',{dateStyle:'long',timeZone:'UTC'}).format(new Date(`${POLICY_EFFECTIVE_DATE}T00:00:00Z`))}</time></p>
   </header>
   <div className="policy-layout">
    <article className="policy-article"><PolicyBody content={policy.content}/></article>
   </div>
   <section className="policy-support" aria-labelledby="policy-support-heading">
    <div><p className="policy-eyebrow">WE'RE HERE TO HELP</p><h2 id="policy-support-heading">Customer Support</h2><p>For questions about this policy or an order, contact {support.storeName||'Nila Collectionz'}.</p>
     <div className="policy-support-links">
      {supportPhone&&<a href={`tel:${phoneHref}`}><Phone aria-hidden="true"/><span>{supportPhone}</span></a>}
      {whatsappDigits&&<a href={`https://wa.me/${whatsappDigits}`} target="_blank" rel="noopener noreferrer"><MessageCircle aria-hidden="true"/><span>WhatsApp Support</span><ArrowUpRight aria-hidden="true"/></a>}
      {email&&<a href={`mailto:${email}`}><Mail aria-hidden="true"/><span>{email}</span></a>}
      {support.address&&<span className="policy-support-address"><MapPin aria-hidden="true"/>{support.address}</span>}
     </div>
     {(support.grievanceName||support.grievanceEmail||support.grievancePhone)&&<p className="policy-grievance">Grievance contact: {support.grievanceName||'Contact'}{support.grievanceEmail?` · ${support.grievanceEmail}`:''}{support.grievancePhone?` · ${support.grievancePhone}`:''}</p>}
     {support.damageComplaintGuidance&&<p className="policy-damage-guidance"><strong>Reporting a product issue:</strong> {support.damageComplaintGuidance}</p>}
     {(support.orderProcessingTimeline||support.refundProcessingTimeline||support.exchangeProcessingTimeline||support.estimatedDeliveryTimeline)&&<div className="policy-support-timelines">
      {support.orderProcessingTimeline&&<p><strong>Order processing:</strong> {support.orderProcessingTimeline}</p>}
      {support.refundProcessingTimeline&&<p><strong>Refund processing:</strong> {support.refundProcessingTimeline}</p>}
      {support.exchangeProcessingTimeline&&<p><strong>Exchange processing:</strong> {support.exchangeProcessingTimeline}</p>}
      {support.estimatedDeliveryTimeline&&<p><strong>Estimated delivery:</strong> {support.estimatedDeliveryTimeline}</p>}
     </div>}
    </div>
   </section>
  </>:<section className="policy-state"><h1>Policy not found</h1><Link className="policy-contact-link" to="/">Return to Nila Collectionz</Link></section>}
 </main>
}
