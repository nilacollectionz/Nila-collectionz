export function getDateKeyInIst(value: string | number | Date) {
 const date = value instanceof Date ? value : new Date(value)
 if (!Number.isFinite(date.getTime())) return ''
 const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
 }).formatToParts(date)
 const part = (type: Intl.DateTimeFormatPartTypes) => parts.find(item => item.type === type)?.value || ''
 return `${part('year')}-${part('month')}-${part('day')}`
}
