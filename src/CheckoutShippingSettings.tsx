import { useEffect, useState } from 'react'
import { Calculator, Info, Layers, Lightbulb, RefreshCw, Save, Truck } from 'lucide-react'
import { INDIAN_STATES_AND_UTS, isIndianState, isStCourierAvailableInState } from './indian-states'
import { useAdminToasts } from './useAdminToasts'
import './checkout-shipping-settings.css'

type Tab='rates'|'calculator'
type DeliveryPartner='ST Courier'|'India Post'
type ShippingRates=Record<DeliveryPartner,number>
type RateInputs=Record<DeliveryPartner,string>
type ShippingCalculation={state:string;totalWeightGrams:number;billedWeightKg:number;ratePerKgPaise:number;shippingChargePaise:number}

const DELIVERY_PARTNERS:DeliveryPartner[]=['ST Courier','India Post']
const EXAMPLE_WEIGHTS=[0.5,1,1.25,2.4,3.2]

async function api<T>(path:string,init?:RequestInit):Promise<T>{
 const response=await fetch(path,{...init,headers:{...(init?.headers||{}),...(init?.body?{'content-type':'application/json'}:{})}})
 if(response.status===401||response.status===403)window.dispatchEvent(new Event('nila-admin-unauthorized'))
 const body=await response.json().catch(()=>null) as (T&{error?:string})|null
 if(!response.ok)throw new Error(body?.error||`Request failed (${response.status})`)
 if(body===null)throw new Error('The server returned an invalid response')
 return body
}

function rateToInput(rates:ShippingRates):RateInputs{
 return{'ST Courier':(rates['ST Courier']/100).toFixed(2),'India Post':(rates['India Post']/100).toFixed(2)}
}

function parseRate(value:string):number|null{
 if(!value.trim())return null
 const rupees=Number(value)
 const paise=Math.round(rupees*100)
 if(!Number.isFinite(rupees)||rupees<0||!Number.isSafeInteger(paise)||Math.abs(rupees*100-paise)>1e-7)return null
 return paise
}

function rateError(value:string):string|null{
 if(!value.trim())return'Enter a rate per kilogram.'
 const rupees=Number(value)
 if(!Number.isFinite(rupees)||rupees<0)return'Rate must be a non-negative amount.'
 if(parseRate(value)===null)return'Use a rate with no more than two decimal places.'
 return null
}

function formatRupees(paise:number,compact=false){
 const value=paise/100
 return`₹${value.toLocaleString('en-IN',{minimumFractionDigits:compact&&paise%100===0?0:2,maximumFractionDigits:2})}`
}

function ParcelIllustration(){
 return <svg className="ship-parcel-illustration" viewBox="0 0 170 92" aria-hidden="true">
  <ellipse cx="87" cy="82" rx="76" ry="7" fill="#F2E6D8"/>
  <path d="m23 49 34-18 35 17-34 19z" fill="#E8B875"/>
  <path d="m23 49 35 18v19L23 68z" fill="#C99051"/>
  <path d="m58 67 34-19v20L58 86z" fill="#D6A061"/>
  <path d="m44 39 13-7 13 7-13 7z" fill="#F4D6A8"/>
  <path d="m82 39 31-16 32 16-31 16z" fill="#EBC58F"/>
  <path d="m82 39 32 16v22L82 61z" fill="#D7A66A"/>
  <path d="m114 55 31-16v22l-31 16z" fill="#C68E53"/>
  <path d="m103 28 10-5 10 5-10 5z" fill="#F8E2BF"/>
  <path d="M125 9a12 12 0 0 0-12 12c0 9 12 21 12 21s12-12 12-21a12 12 0 0 0-12-12m0 16a5 5 0 1 1 0-10 5 5 0 0 1 0 10" fill="#C85A3B"/>
 </svg>
}

function CheckoutSteps(){
 const steps=['Product weights and quantities are combined into a shipment weight.','Any fractional kilogram is rounded up.','Customer selects ST Courier or India Post.','The courier rate is applied per billable kilogram.']
 return <ol className="ship-steps">{steps.map((step,index)=><li key={step}><span className="ship-step-number">{index+1}</span><span>{step}</span></li>)}</ol>
}

export default function CheckoutShippingSettings(){
 const {notify}=useAdminToasts()
 const [tab,setTab]=useState<Tab>('rates')
 const [rates,setRates]=useState<RateInputs>({'ST Courier':'','India Post':''})
 const [savedRates,setSavedRates]=useState<ShippingRates|null>(null)
 const [ratesLoaded,setRatesLoaded]=useState(false)
 const [ratesLoading,setRatesLoading]=useState(true)
 const [ratesSaving,setRatesSaving]=useState(false)
 const [calculating,setCalculating]=useState(false)
 const [calculator,setCalculator]=useState({state:'',deliveryPartner:'' as DeliveryPartner|'',weightKg:''})
 const [calculation,setCalculation]=useState<ShippingCalculation|null>(null)
 const availableCalculatorPartners:DeliveryPartner[]=!isIndianState(calculator.state)?[]:isStCourierAvailableInState(calculator.state)?DELIVERY_PARTNERS:['India Post']
 const parsedRates={'ST Courier':parseRate(rates['ST Courier']),'India Post':parseRate(rates['India Post'])}
 const rateErrors={'ST Courier':rateError(rates['ST Courier']),'India Post':rateError(rates['India Post'])}
 const hasRateErrors=DELIVERY_PARTNERS.some(partner=>rateErrors[partner]!==null)
 const previewChanged=ratesLoaded&&DELIVERY_PARTNERS.some(partner=>parsedRates[partner]===null||parsedRates[partner]!==savedRates?.[partner])

 useEffect(()=>{
  let active=true
  api<{ratesPerKgPaise:ShippingRates}>('/api/admin/shipping/rates').then(result=>{
   if(active){
    setRates(rateToInput(result.ratesPerKgPaise))
    setSavedRates(result.ratesPerKgPaise)
    setRatesLoaded(true)
   }
  }).catch(error=>{if(active)notify('error',error instanceof Error?error.message:'Unable to load shipping rates')}).finally(()=>{if(active)setRatesLoading(false)})
  return()=>{active=false}
 },[notify])

 const refreshRates=async()=>{
  setRatesLoading(true)
  try{
   const result=await api<{ratesPerKgPaise:ShippingRates}>('/api/admin/shipping/rates')
   setRates(rateToInput(result.ratesPerKgPaise))
   setSavedRates(result.ratesPerKgPaise)
   setRatesLoaded(true)
  }catch(error){notify('error',error instanceof Error?error.message:'Unable to load shipping rates')}
  finally{setRatesLoading(false)}
 }

 const saveRates=async()=>{
  if(hasRateErrors||!ratesLoaded)return
  const ratesInPaise:ShippingRates={'ST Courier':parsedRates['ST Courier']!,'India Post':parsedRates['India Post']!}
  setRatesSaving(true)
  try{
   const result=await api<{success:boolean;ratesPerKgPaise:ShippingRates}>('/api/admin/shipping/rates',{method:'PUT',body:JSON.stringify({ratesPerKgPaise:ratesInPaise})})
   setRates(rateToInput(result.ratesPerKgPaise))
   setSavedRates(result.ratesPerKgPaise)
   setRatesLoaded(true)
   notify('success','Shipping rates updated successfully.')
  }catch(error){notify('error',error instanceof Error?error.message:'Unable to save shipping rates.')}
  finally{setRatesSaving(false)}
 }

 const runCalculator=async()=>{
  if(!isIndianState(calculator.state)){
   notify('error','Select a state.')
   return
  }
  if(!calculator.deliveryPartner){
   notify('error','Choose a delivery method.')
   return
  }
  const weightText=calculator.weightKg.trim()
  const weightKg=Number(weightText)
  const totalWeightGrams=Math.round(weightKg*1000)
  if(!/^\d+(?:\.\d{1,3})?$/.test(weightText)||!Number.isSafeInteger(totalWeightGrams)||totalWeightGrams<=0){
   notify('error','Enter a shipment weight greater than zero with up to three decimal places.')
   return
  }
  setCalculating(true)
  setCalculation(null)
  try{
   const result=await api<ShippingCalculation>('/api/admin/shipping/calculate',{method:'POST',body:JSON.stringify({state:calculator.state,deliveryPartner:calculator.deliveryPartner,totalWeightGrams})})
   setCalculation(result)
  }catch(error){notify('error',error instanceof Error?error.message:'Unable to calculate shipping.')}
  finally{setCalculating(false)}
 }

 return <div className="ship-settings">
  <header className="ship-heading">
   <span className="ship-heading-icon"><Truck size={30} strokeWidth={1.8}/></span>
   <div className="ship-heading-copy"><h2>Checkout &amp; Shipping</h2><p>Configure courier rates and calculate shipping charges.</p></div>
   <button type="button" className="ship-refresh" aria-label="Refresh saved shipping rates" disabled={ratesLoading} onClick={()=>void refreshRates()}><RefreshCw size={16}/>Refresh</button>
  </header>
  <nav className="ship-tabs" aria-label="Shipping settings tabs">
   <button type="button" className={tab==='rates'?'active':''} aria-pressed={tab==='rates'} onClick={()=>setTab('rates')}><Layers size={17}/>Shipping Rates</button>
   <button type="button" className={tab==='calculator'?'active':''} aria-pressed={tab==='calculator'} onClick={()=>setTab('calculator')}><Calculator size={17}/>Shipping Calculator</button>
  </nav>

  <div className="ship-content-layout">
   {tab==='rates'?<section className="ship-card ship-rate-card">
    <div className="ship-rate-card-heading">
     <div><h3>Shipping Rates</h3><p>Set delivery charges per kilogram for both couriers.</p></div>
     <ParcelIllustration/>
    </div>
    {ratesLoading?<div className="ship-rate-status"><span className="ship-loading-spinner"/>Loading saved rates…</div>:!ratesLoaded?<div className="ship-rate-status ship-rate-status-error"><span>Saved rates could not be loaded.</span><button type="button" onClick={()=>void refreshRates()}>Try again</button></div>:<div className="ship-courier-list">
     {DELIVERY_PARTNERS.map(partner=>{
      const error=rateErrors[partner]
      return <div className={`ship-courier-row ${partner==='ST Courier'?'st-row':'post-row'}`} key={partner}>
       <div className="ship-courier-identity">
        <span className="ship-courier-icon">{partner==='ST Courier'?<Truck size={34} strokeWidth={1.8}/>:<img className="ship-india-post-logo" src="/india-post-logo.png" alt="India Post logo"/>}</span>
        <span className="ship-courier-copy"><strong>{partner}</strong><small>{partner==='ST Courier'?'Available in Tamil Nadu, Karnataka & Kerala':'Pan-India Delivery'}</small></span>
       </div>
       <label className="ship-rate-entry">
        <span className="ship-rate-label">Rate per kilogram</span>
        <span className={`ship-rate-control${error?' invalid':''}`}>
         <span className="ship-rate-currency">₹</span>
         <input aria-label={`${partner} rate per kilogram`} aria-invalid={Boolean(error)} inputMode="decimal" type="number" min="0" step="0.01" value={rates[partner]} onChange={event=>setRates(current=>({...current,[partner]:event.target.value}))}/>
         <span className="ship-rate-unit">/ kg</span>
        </span>
        {error&&<small className="ship-rate-error" role="alert">{error}</small>}
       </label>
      </div>
     })}
    </div>}
    <div className="ship-rate-footer">
     <p className="ship-rate-note"><Info size={18}/><span>Shipping is calculated from each product’s configured weight and quantity. Any fraction of a kilogram is rounded up.</span></p>
     <button type="button" className="ship-primary" disabled={ratesLoading||ratesSaving||!ratesLoaded||hasRateErrors} onClick={()=>void saveRates()}><Save size={16}/>{ratesSaving?'Saving…':'Save Shipping Rates'}</button>
    </div>
   </section>:<section className="ship-card ship-calculator-card">
    <div className="ship-card-title"><div><h3>Shipping Calculator</h3><p>Calculate a charge using the shipment weight and saved courier rate.</p></div></div>
    <div className="ship-calculator-fields">
     <label>State<select aria-label="State" value={calculator.state} onChange={event=>{const state=event.target.value;setCalculator(current=>({...current,state,deliveryPartner:state?(isStCourierAvailableInState(state)&&current.deliveryPartner==='ST Courier'?'ST Courier':'India Post'):''}));setCalculation(null)}}><option value="">Select a state or union territory</option>{INDIAN_STATES_AND_UTS.map(state=><option key={state} value={state}>{state}</option>)}</select></label>
     <label>Delivery Method<select aria-label="Delivery Method" value={calculator.deliveryPartner} disabled={!calculator.state} onChange={event=>{setCalculator(current=>({...current,deliveryPartner:event.target.value as DeliveryPartner}));setCalculation(null)}}><option value="">Select a state first</option>{availableCalculatorPartners.map(partner=><option key={partner} value={partner}>{partner}</option>)}</select></label>
     <label>Total Shipment Weight (kg)<input aria-label="Total Shipment Weight (kg)" type="number" min="0.001" step="0.001" value={calculator.weightKg} onChange={event=>{setCalculator(current=>({...current,weightKg:event.target.value}));setCalculation(null)}} placeholder="e.g. 1.25"/></label>
     <button type="button" className="ship-primary ship-calculate-button" disabled={calculating} onClick={()=>void runCalculator()}>{calculating?'Calculating…':'Calculate'}</button>
    </div>
    {calculation&&<div className="ship-calculation-result">
     <div><span>Shipment Weight</span><strong className="ship-number">{(calculation.totalWeightGrams/1000).toLocaleString('en-IN')} kg</strong></div>
     <div><span>Billable Weight</span><strong className="ship-number">{calculation.billedWeightKg} kg × {formatRupees(calculation.ratePerKgPaise)}/kg</strong></div>
     <div className="ship-calculation-charge"><span>Shipping Charge</span><strong className="ship-number">{formatRupees(calculation.shippingChargePaise)}</strong></div>
    </div>}
   </section>}

   <aside className="ship-side-column">
    <section className="ship-card ship-how-card">
     <div className="ship-card-title"><span className="ship-side-title-icon"><Lightbulb size={20}/></span><h3>How It Works</h3></div>
     <CheckoutSteps/>
     <div className="ship-example-divider"/>
     <div className="ship-example-heading"><span className="ship-side-title-icon"><Calculator size={18}/></span><h3>Example</h3><span className={`ship-example-status${previewChanged?' is-preview':''}`}>{ratesLoaded?previewChanged?'Unsaved preview':'Current saved rates':'Rates unavailable'}</span></div>
     <div className="ship-example-table-wrap">
      <table className="ship-example-table">
      <thead><tr><th>Shipment Weight</th><th>ST Courier{parsedRates['ST Courier']===null?'':` (${formatRupees(parsedRates['ST Courier'],true)}/kg)`}</th><th>India Post{parsedRates['India Post']===null?'':` (${formatRupees(parsedRates['India Post'],true)}/kg)`}</th></tr></thead>
      <tbody>{EXAMPLE_WEIGHTS.map(weight=>{
        const stRate=parsedRates['ST Courier']
        const postRate=parsedRates['India Post']
       const billableKg=Math.ceil(weight)
       return <tr key={weight}><td className="ship-number">{weight} kg → {billableKg} kg billed</td><td className="ship-number">{ratesLoaded&&stRate!==null?formatRupees(stRate*billableKg,true):'—'}</td><td className="ship-number">{ratesLoaded&&postRate!==null?formatRupees(postRate*billableKg,true):'—'}</td></tr>
       })}</tbody>
      </table>
     </div>
    </section>
   </aside>
  </div>
 </div>
}
