export type ProductImageVariant = {
 key: string
 url: string
 width: number
}

export function getProductImageSrcSet(variants?: readonly ProductImageVariant[]): string {
 if(!Array.isArray(variants))return''
 const widths=new Map<number,string>()
 for(const variant of variants){
  if(!variant||!Number.isSafeInteger(variant.width)||variant.width<=0||typeof variant.url!=='string'||!variant.url.trim())continue
  widths.set(variant.width,variant.url)
 }
 return[...widths].sort(([left],[right])=>left-right).map(([width,url])=>`${url} ${width}w`).join(', ')
}
