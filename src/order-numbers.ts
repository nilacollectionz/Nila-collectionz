type OrderNumberFields = {
 displayOrderNumber?: unknown
 orderNumber?: unknown
 _id?: unknown
}

export function formatSequentialOrderNumber(sequence: number) {
 if (!Number.isSafeInteger(sequence) || sequence < 1) throw new RangeError('Order sequence must be a positive safe integer.')
 return `NC-${String(sequence).padStart(6, '0')}`
}

export function assignSequentialDisplayNumbers<T extends { _id?: unknown; createdAt?: unknown }>(orders: T[]) {
 const createdAt=(order:T)=>{
  const time=Date.parse(String(order.createdAt||''))
  return Number.isFinite(time)?time:Number.POSITIVE_INFINITY
 }
 return [...orders].sort((left,right)=>{
  const dateDifference=createdAt(left)-createdAt(right)
  if(dateDifference)return dateDifference
  const leftId=String(left._id||'')
  const rightId=String(right._id||'')
  return leftId<rightId?-1:leftId>rightId?1:0
 }).map((order,index)=>({...order,displayOrderNumber:formatSequentialOrderNumber(index+1)}))
}

export function getOrderDisplayNumber(order: OrderNumberFields) {
 for (const value of [order.displayOrderNumber, order.orderNumber, order._id]) {
  if (typeof value === 'string' && value.trim()) return value
 }
 return ''
}
