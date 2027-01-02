import { useEffect, useRef, useState, type ImgHTMLAttributes } from 'react'
import './product-image.css'

type Props=Omit<ImgHTMLAttributes<HTMLImageElement>,'src'|'srcSet'|'onError'|'onLoad'> & {
 src:string
 srcSet?:string
 fallbackClassName?:string
}

const MAX_RETRIES=2
type ImageState={src:string;attempt:number;usingResponsiveSource:boolean;failed:boolean}

function withRetryQuery(src:string,attempt:number){
 try{
  const url=new URL(src,window.location.origin)
  url.searchParams.set('__image_retry',String(attempt))
  return url.href
 }catch{return src}
}

export function ProductImage({src,srcSet,sizes,className='',fallbackClassName='',alt,...imageProps}:Props){
 const [storedState,setStoredState]=useState<ImageState>({src,attempt:0,usingResponsiveSource:Boolean(srcSet),failed:false})
 const state=storedState.src===src?storedState:{src,attempt:0,usingResponsiveSource:Boolean(srcSet),failed:false}
 const retryTimer=useRef<number|null>(null)

 useEffect(()=>()=>{if(retryTimer.current!==null)window.clearTimeout(retryTimer.current)},[src])

 if(state.failed)return <span className={`${className} ${fallbackClassName} product-image-unavailable`.trim()} role="img" aria-label={`${alt||'Product'} image unavailable`}>Image unavailable</span>

 const image=<img
  {...imageProps}
  src={state.attempt===0?src:withRetryQuery(src,state.attempt)}
  alt={alt}
  sizes={sizes}
  className={`${className} product-image-loading${state.attempt>0?' product-image-retrying':''}`.trim()}
  decoding={imageProps.decoding||'async'}
  onLoad={event=>{event.currentTarget.classList.remove('product-image-loading','product-image-retrying')}}
  onError={()=>{
   if(state.usingResponsiveSource){setStoredState({src,attempt:0,usingResponsiveSource:false,failed:false});return}
   if(state.attempt<MAX_RETRIES){
    if(retryTimer.current!==null)window.clearTimeout(retryTimer.current)
    retryTimer.current=window.setTimeout(()=>setStoredState(current=>current.src===src?{...current,attempt:state.attempt+1}:current),350*(state.attempt+1))
    return
   }
   setStoredState({src,attempt:state.attempt,usingResponsiveSource:false,failed:true})
  }}
 />

 return state.usingResponsiveSource&&srcSet?<picture className="product-image-picture"><source type="image/webp" srcSet={srcSet} sizes={sizes}/>{image}</picture>:image
}
