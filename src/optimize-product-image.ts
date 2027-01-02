export type GeneratedProductImageVariant={file:File;width:number}

const PRODUCT_IMAGE_WIDTHS=[160,480,800,1200] as const
const MAX_IMAGE_DIMENSION=12000
const MAX_IMAGE_PIXELS=40000000

function canvasToWebp(canvas:HTMLCanvasElement):Promise<Blob>{
 return new Promise((resolve,reject)=>{
  canvas.toBlob(blob=>{
   if(!blob){reject(new Error('The selected image could not be optimized.'));return}
   if(blob.type!=='image/webp'){reject(new Error('This browser cannot create WebP product images.'));return}
   resolve(blob)
  },'image/webp',0.94)
 })
}

export async function createResponsiveProductImageVariants(file:File):Promise<GeneratedProductImageVariant[]>{
 if(typeof createImageBitmap!=='function')throw new Error('This browser cannot optimize product images. Please use a current browser.')
 let bitmap:ImageBitmap
 try{bitmap=await createImageBitmap(file)}
 catch{throw new Error('The selected image is invalid or could not be decoded.')}
 try{
  const {width,height}=bitmap
  if(!width||!height||width>MAX_IMAGE_DIMENSION||height>MAX_IMAGE_DIMENSION||width*height>MAX_IMAGE_PIXELS)throw new Error('Image dimensions are too large. Use an image under 40 megapixels.')
  const variants:GeneratedProductImageVariant[]=[]
  let variantsSize=0
  const name=file.name.replace(/\.[^.]+$/,'')||'product-image'
  for(const targetWidth of PRODUCT_IMAGE_WIDTHS){
   if(targetWidth>=width)continue
   const targetHeight=Math.max(1,Math.round(height*targetWidth/width))
   const canvas=document.createElement('canvas')
   canvas.width=targetWidth
   canvas.height=targetHeight
   const context=canvas.getContext('2d')
   if(!context)throw new Error('The selected image could not be optimized.')
   context.imageSmoothingEnabled=true
   context.imageSmoothingQuality='high'
   context.drawImage(bitmap,0,0,targetWidth,targetHeight)
   const blob=await canvasToWebp(canvas)
   if(blob.size<file.size-variantsSize){
    variants.push({file:new File([blob],`${name}-${targetWidth}.webp`,{type:'image/webp'}),width:targetWidth})
    variantsSize+=blob.size
   }
   canvas.width=0
   canvas.height=0
  }
  return variants
 }finally{bitmap.close()}
}
