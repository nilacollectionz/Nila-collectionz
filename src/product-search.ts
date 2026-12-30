import { COLLECTION_CATEGORIES } from './collection-categories'

type SearchableProduct={name:string;category?:string;description?:string;sku?:string}

export function normalizeProductSearchQuery(value:string):string{
 return value.trim().replace(/\s+/g,' ').toLocaleLowerCase()
}

export function getProductCategoryLabel(category?:string):string{
 if(!category)return'Saree'
 const known=COLLECTION_CATEGORIES.find(item=>item.id===category)
 return known?.title||category.replace(/[-_]+/g,' ').replace(/\b\w/g,char=>char.toUpperCase())
}

export function productMatchesSearch(product:SearchableProduct,query:string):boolean{
 const terms=normalizeProductSearchQuery(query).split(' ').filter(Boolean)
 if(!terms.length)return true
 const categoryTitle=getProductCategoryLabel(product.category)
 const searchableText=[product.name,product.category,categoryTitle,product.description,product.sku].filter(Boolean).join(' ').toLocaleLowerCase().replace(/\s+/g,' ')
 return terms.every(term=>searchableText.includes(term))
}
