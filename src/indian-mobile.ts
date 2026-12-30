export const normalizeIndianMobile=(value:unknown):string|null=>{
 let digits=String(value??'').trim().replace(/\D/g,'')
 if(digits.startsWith('0091')&&digits.length===14)digits=digits.slice(4)
 else if(digits.startsWith('91')&&digits.length===12)digits=digits.slice(2)
 else if(digits.startsWith('0')&&digits.length===11)digits=digits.slice(1)
 return /^[6-9]\d{9}$/.test(digits)?`+91${digits}`:null
}
