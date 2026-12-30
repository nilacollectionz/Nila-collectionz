export function sanitizeCsvValue(value:unknown):string{
 if(typeof value==='number'||typeof value==='bigint'||typeof value==='boolean')return String(value)
 const raw=String(value??'')
 const cleaned=raw.replace(/[\t\r]/g,' ').replace(/\n/g,'\n')
 const trimmed=cleaned.replace(/^[\s]+/,'')
 const safe=/^[=+\-@]/.test(trimmed)?`'${cleaned}`:cleaned
 return safe.replace(/"/g,'""')
}
