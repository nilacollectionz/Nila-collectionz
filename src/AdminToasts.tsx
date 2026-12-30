import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from 'lucide-react'
import { AdminToastContext, type AdminToastType } from './admin-toast-context'
import './admin-toasts.css'

type AdminToast={id:number;type:AdminToastType;title:string;description:string;duration:number|null}
const TITLES:Record<AdminToastType,string>={success:'Success',error:'Something went wrong',warning:'Please note',info:'Information'}
const DURATIONS:Record<AdminToastType,number|null>={success:4000,error:null,warning:6000,info:4000}

function AdminToastItem({toast,onDismiss}:{toast:AdminToast;onDismiss:(id:number)=>void}){
 const remaining=useRef(toast.duration)
 const startedAt=useRef(0)
 const timeout=useRef<number|null>(null)
 const [paused,setPaused]=useState(false)
 const start=useCallback(()=>{
  if(remaining.current===null)return
  startedAt.current=Date.now()
  timeout.current=window.setTimeout(()=>onDismiss(toast.id),remaining.current)
 },[onDismiss,toast.id])
 useEffect(()=>{
  start()
  return()=>{if(timeout.current!==null)window.clearTimeout(timeout.current)}
 },[start])
 const pause=()=>{
  if(remaining.current===null||timeout.current===null)return
  window.clearTimeout(timeout.current)
  timeout.current=null
  remaining.current=Math.max(0,remaining.current-(Date.now()-startedAt.current))
  setPaused(true)
 }
 const resume=()=>{
  if(!paused)return
  setPaused(false)
  start()
 }
 const Icon=toast.type==='success'?CheckCircle2:toast.type==='error'?AlertCircle:toast.type==='warning'?TriangleAlert:Info
 const handlePointerEnter=(event:PointerEvent<HTMLElement>)=>{if(event.pointerType!=='touch')pause()}
 return <article
  className={`admin-toast-card is-${toast.type}${paused?' is-paused':''}`}
  role={toast.type==='error'?'alert':'status'}
  aria-live={toast.type==='error'?'assertive':'polite'}
  onPointerEnter={handlePointerEnter}
  onPointerLeave={resume}
  onFocus={pause}
  onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))resume()}}
 >
  <span className="admin-toast-icon"><Icon aria-hidden="true"/></span>
  <div className="admin-toast-copy"><strong>{toast.title}</strong><p>{toast.description}</p></div>
  <button className="admin-toast-close" type="button" aria-label="Dismiss notification" onClick={()=>onDismiss(toast.id)}><X aria-hidden="true"/></button>
  <span className={`admin-toast-progress${toast.duration===null?' is-persistent':''}`} style={toast.duration===null?undefined:{'--toast-duration':`${toast.duration}ms`} as CSSProperties}/>
 </article>
}

export function AdminToastProvider({children}:{children:ReactNode}){
 const [toasts,setToasts]=useState<AdminToast[]>([])
 const nextId=useRef(0)
 const notify=useCallback((type:AdminToastType,description:string,title=TITLES[type])=>{
  const cleanDescription=description.trim()
  if(!cleanDescription)return
  setToasts(current=>{
   if(current.some(toast=>toast.type===type&&toast.title===title&&toast.description===cleanDescription))return current
   return [...current,{id:++nextId.current,type,title,description:cleanDescription,duration:DURATIONS[type]}]
  })
 },[])
 const dismiss=useCallback((id:number)=>setToasts(current=>current.filter(toast=>toast.id!==id)),[])
 return <AdminToastContext.Provider value={{notify}}>
  {children}
  {createPortal(<div className="admin-toast-viewport" aria-label="Notifications">{[...toasts].reverse().map(toast=><AdminToastItem key={toast.id} toast={toast} onDismiss={dismiss}/>)}</div>,document.body)}
 </AdminToastContext.Provider>
}
