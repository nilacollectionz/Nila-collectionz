import { useRef, useState } from 'react'
import { Bold, Eye, Heading2, Italic, List, ListOrdered, Pencil } from 'lucide-react'
import './product-description.css'

type InlinePart = { type: 'text' | 'bold' | 'italic'; value: string }

function parseInline(text: string): InlinePart[] {
  const parts: InlinePart[] = []
  const pattern = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g
  let lastIndex = 0

  for (const match of text.matchAll(pattern)) {
    const index = match.index
    if (index > lastIndex) parts.push({ type: 'text', value: text.slice(lastIndex, index) })
    parts.push({ type: match[1] ? 'bold' : 'italic', value: match[1] || match[2] })
    lastIndex = index + match[0].length
  }
  if (lastIndex < text.length) parts.push({ type: 'text', value: text.slice(lastIndex) })
  return parts
}

function InlineText({ text }: { text: string }) {
  return <>{parseInline(text).map((part, index) => {
    if (part.type === 'bold') return <strong key={index}>{part.value}</strong>
    if (part.type === 'italic') return <em key={index}>{part.value}</em>
    return <span key={index}>{part.value}</span>
  })}</>
}

function isBullet(line: string) {
  return /^\s*[-*+]\s+/.test(line)
}

function isNumbered(line: string) {
  return /^\s*\d+[.)]\s+/.test(line)
}

export function ProductDescription({ description, className = '' }: { description: string; className?: string }) {
  const lines = description.replace(/\r\n?/g, '\n').split('\n')
  const blocks = []

  for (let index = 0; index < lines.length;) {
    const line = lines[index]
    if (!line.trim()) {
      index++
      continue
    }

    const heading = line.match(/^\s*(#{2,3})\s+(.+?)\s*#*\s*$/)
    if (heading) {
      const Heading = heading[1].length === 2 ? 'h2' : 'h3'
      blocks.push(<Heading key={index}><InlineText text={heading[2]}/></Heading>)
      index++
      continue
    }

    if (isBullet(line) || isNumbered(line)) {
      const ordered = isNumbered(line)
      const items = []
      while (index < lines.length && (ordered ? isNumbered(lines[index]) : isBullet(lines[index]))) {
        const content = lines[index].replace(ordered ? /^\s*\d+[.)]\s+/ : /^\s*[-*+]\s+/, '')
        items.push(<li key={index}><InlineText text={content}/></li>)
        index++
      }
      blocks.push(ordered ? <ol key={`list-${index}`}>{items}</ol> : <ul key={`list-${index}`}>{items}</ul>)
      continue
    }

    const paragraph = []
    while (index < lines.length && lines[index].trim() && !/^\s*#{2,3}\s+/.test(lines[index]) && !isBullet(lines[index]) && !isNumbered(lines[index])) {
      paragraph.push(lines[index])
      index++
    }
    blocks.push(<p key={`paragraph-${index}`}>{paragraph.map((text, lineIndex) => <span key={lineIndex}>{lineIndex > 0 && <br/>}<InlineText text={text}/></span>)}</p>)
  }

  return <div className={`product-description ${className}`.trim()}>{blocks}</div>
}

type ProductDescriptionEditorProps = {
  initialValue: string
}

export function ProductDescriptionEditor({ initialValue }: ProductDescriptionEditorProps) {
  const [value, setValue] = useState(initialValue)
  const [mode, setMode] = useState<'edit' | 'preview'>('edit')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const wrapSelection = (before: string, after: string) => {
    const textarea = textareaRef.current
    if (!textarea) return
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const selected = value.slice(start, end)
    const next = `${value.slice(0, start)}${before}${selected || 'text'}${after}${value.slice(end)}`
    setValue(next)
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(start + before.length, start + before.length + (selected ? selected.length : 'text'.length))
    })
  }

  const prefixLines = (prefix: string) => {
    const textarea = textareaRef.current
    if (!textarea) return
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const starts = [0]
    for (let index = 0; index < value.length; index++) if (value[index] === '\n') starts.push(index + 1)
    const lineAt = (position: number) => starts.reduce((line, lineStart, index) => lineStart <= position ? index : line, 0)
    const firstLine = lineAt(start)
    const lastLine = lineAt(Math.max(start, end - 1))
    const selectedLines = value.split('\n')
    for (let index = firstLine; index <= lastLine; index++) selectedLines[index] = `${prefix}${selectedLines[index]}`
    setValue(selectedLines.join('\n'))
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(start + prefix.length, end + prefix.length * (lastLine - firstLine + 1))
    })
  }

  return <div className="product-description-editor">
    <div className="product-description-editor-heading">
      <label htmlFor="product-description-input">Description</label>
      <div className="product-description-mode" role="tablist" aria-label="Description mode">
        <button type="button" role="tab" aria-selected={mode === 'edit'} className={mode === 'edit' ? 'active' : ''} onClick={() => setMode('edit')}><Pencil aria-hidden="true"/>Edit</button>
        <button type="button" role="tab" aria-selected={mode === 'preview'} className={mode === 'preview' ? 'active' : ''} onClick={() => setMode('preview')}><Eye aria-hidden="true"/>Preview</button>
      </div>
    </div>
    {mode === 'edit' ? <>
      <div className="product-description-toolbar" role="toolbar" aria-label="Format description">
        <button type="button" aria-label="Bold" title="Bold" onClick={() => wrapSelection('**', '**')}><Bold aria-hidden="true"/><span>Bold</span></button>
        <button type="button" aria-label="Italic" title="Italic" onClick={() => wrapSelection('*', '*')}><Italic aria-hidden="true"/><span>Italic</span></button>
        <button type="button" aria-label="Heading" title="Heading" onClick={() => prefixLines('## ')}><Heading2 aria-hidden="true"/><span>Heading</span></button>
        <button type="button" aria-label="Bullet List" title="Bullet List" onClick={() => prefixLines('- ')}><List aria-hidden="true"/><span>Bullet List</span></button>
        <button type="button" aria-label="Numbered List" title="Numbered List" onClick={() => prefixLines('1. ')}><ListOrdered aria-hidden="true"/><span>Numbered List</span></button>
      </div>
      <textarea id="product-description-input" ref={textareaRef} name="description" value={value} onChange={event => setValue(event.target.value)} placeholder="Describe the saree, weave and finish"/>
    </> : <>
      <input type="hidden" name="description" value={value}/>
      {value ? <ProductDescription description={value} className="product-description-preview"/> : <p className="product-description-empty">Your formatted description preview will appear here.</p>}
    </>}
    <p className="product-description-help">Use **bold**, *italic*, ## heading, ### subheading, - bullets, or 1. numbered lists.</p>
  </div>
}
