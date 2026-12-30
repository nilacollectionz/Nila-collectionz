import { Fragment } from 'react'

export function PolicyBody({content,className=''}:{content:string;className?:string}){
 const blocks:string[]=[]
 let lines:string[]=[]
 const flush=()=>{if(lines.length){blocks.push(lines.join('\n'));lines=[]}}
 for(const line of content.split(/\r?\n/)){
  if(/^##\s+.+$/.test(line.trim())){
   flush()
   blocks.push(line.trim())
  }else if(line.trim())lines.push(line)
  else flush()
 }
 flush()
 return <div className={`policy-body${className?` ${className}`:''}`}>
  {blocks.map((block,index)=>{
   const heading=block.match(/^##\s+(.+)$/)
   if(heading){
    return <h2 key={index}>{heading[1].trim()}</h2>
   }
   const lines=block.split('\n')
   const bullets=lines.every(line=>/^\s*-\s+/.test(line))
   if(bullets)return <ul key={index}>{lines.map((line,lineIndex)=><li key={lineIndex}>{line.replace(/^\s*-\s+/,'')}</li>)}</ul>
   const ordered=lines.every(line=>/^\s*\d+\.\s+/.test(line))
   if(ordered)return <ol key={index}>{lines.map((line,lineIndex)=><li key={lineIndex}>{line.replace(/^\s*\d+\.\s+/,'')}</li>)}</ol>
   return <p key={index}>{lines.map((line,lineIndex)=><Fragment key={lineIndex}>{lineIndex>0&&<br/>}{line}</Fragment>)}</p>
  })}
 </div>
}
