import { Check, ChevronDown, Search, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { INDIAN_STATES_AND_UTS } from './indian-states'
import './checkout-state-dropdown.css'

const SORTED_STATES = [...INDIAN_STATES_AND_UTS].sort((first, second) => first.localeCompare(second, 'en'))

type Props = {
 value: string
 onChange: (state: string) => void
}

type DropdownPosition = {
 left: number
 top: number
 width: number
 maxHeight: number
 viewportHeight: number
}

export default function SearchableStateDropdown({ value, onChange }: Props) {
 const [open, setOpen] = useState(false)
 const [query, setQuery] = useState('')
 const [activeIndex, setActiveIndex] = useState(0)
 const [isMobile, setIsMobile] = useState(false)
 const [position, setPosition] = useState<DropdownPosition | null>(null)
 const triggerRef = useRef<HTMLButtonElement | null>(null)
 const searchRef = useRef<HTMLInputElement | null>(null)
 const listRef = useRef<HTMLDivElement | null>(null)

 const filteredStates = useMemo(() => {
  const normalizedQuery = query.trim().toLocaleLowerCase()
  return SORTED_STATES.filter(state => state.toLocaleLowerCase().includes(normalizedQuery))
 }, [query])

 const close = useCallback(() => {
  searchRef.current?.blur()
  setOpen(false)
  setQuery('')
  triggerRef.current?.focus()
 }, [])

 const updatePosition = useCallback(() => {
  const trigger = triggerRef.current
  if (!trigger) return

  const mobile = window.matchMedia('(max-width: 767px)').matches
  setIsMobile(current => current === mobile ? current : mobile)
  if (mobile) {
   const viewport = window.visualViewport
   const viewportHeight = viewport?.height ?? window.innerHeight
   const nextPosition = {
    left: 0,
    top: viewport?.offsetTop ?? 0,
    width: (viewport?.width ?? window.innerWidth) - 20,
    maxHeight: Math.max(160, Math.min(620, viewportHeight - 24)),
    viewportHeight,
   }
   setPosition(current => current && current.left === nextPosition.left && current.top === nextPosition.top && current.width === nextPosition.width && current.maxHeight === nextPosition.maxHeight && current.viewportHeight === nextPosition.viewportHeight ? current : nextPosition)
   return
  }

  const rect = trigger.getBoundingClientRect()
  const gap = 8
  const edge = 8
  const spaceBelow = window.innerHeight - rect.bottom - gap - edge
  const spaceAbove = rect.top - gap - edge
  const placeBelow = spaceBelow >= 280 || spaceBelow >= spaceAbove
  const availableSpace = Math.max(120, Math.min(280, Math.max(spaceBelow, spaceAbove)))
  const width = Math.min(rect.width, window.innerWidth - edge * 2)
  const left = Math.max(edge, Math.min(rect.left, window.innerWidth - width - edge))
  const top = placeBelow
   ? Math.min(window.innerHeight - availableSpace - edge, rect.bottom + gap)
   : Math.max(edge, rect.top - availableSpace - gap)

  const nextPosition = { left, top, width, maxHeight: availableSpace, viewportHeight: window.innerHeight }
  setPosition(current => current && current.left === nextPosition.left && current.top === nextPosition.top && current.width === nextPosition.width && current.maxHeight === nextPosition.maxHeight && current.viewportHeight === nextPosition.viewportHeight ? current : nextPosition)
 }, [])

 const openMenu = () => {
  const selectedIndex = SORTED_STATES.indexOf(value as (typeof SORTED_STATES)[number])
  updatePosition()
  setQuery('')
  setActiveIndex(Math.max(0, selectedIndex))
  setOpen(true)
 }

 const selectState = (state: string) => {
  onChange(state)
  setOpen(false)
  setQuery('')
  triggerRef.current?.focus()
 }

 const handleSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
  if (event.key === 'Escape') {
   event.preventDefault()
   close()
   return
  }

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
   event.preventDefault()
   if (!filteredStates.length) return
   setActiveIndex(index => event.key === 'ArrowDown'
    ? (index + 1) % filteredStates.length
    : (index - 1 + filteredStates.length) % filteredStates.length)
   return
  }

  if (event.key === 'Home' || event.key === 'End') {
   event.preventDefault()
   setActiveIndex(event.key === 'Home' ? 0 : filteredStates.length - 1)
   return
  }

  if (event.key === 'Enter' && filteredStates[activeIndex]) {
   event.preventDefault()
   selectState(filteredStates[activeIndex])
  }
 }

 useEffect(() => {
  if (!open) return

  const scrollY = window.scrollY
  const previousBodyStyles = {
   overflow: document.body.style.overflow,
   position: document.body.style.position,
   top: document.body.style.top,
   width: document.body.style.width,
  }
  const previousRootOverflow = document.documentElement.style.overflow
  const closeOnEscape = (event: KeyboardEvent) => {
   if (event.key === 'Escape') {
    event.preventDefault()
    close()
   }
  }

  document.body.style.overflow = 'hidden'
  document.body.style.position = 'fixed'
  document.body.style.top = `-${scrollY}px`
  document.body.style.width = '100%'
  document.documentElement.style.overflow = 'hidden'
  window.addEventListener('keydown', closeOnEscape)
  return () => {
   document.body.style.overflow = previousBodyStyles.overflow
   document.body.style.position = previousBodyStyles.position
   document.body.style.top = previousBodyStyles.top
   document.body.style.width = previousBodyStyles.width
   document.documentElement.style.overflow = previousRootOverflow
   window.scrollTo(0, scrollY)
   window.removeEventListener('keydown', closeOnEscape)
  }
 }, [close, open])

 useLayoutEffect(() => {
  if (!open) return

  const initialFrame = window.requestAnimationFrame(() => {
   updatePosition()
   if (!window.matchMedia('(max-width: 767px)').matches) searchRef.current?.focus()
  })
  const handleViewportChange = () => updatePosition()
  window.addEventListener('resize', handleViewportChange)
  window.addEventListener('scroll', handleViewportChange, true)
  window.visualViewport?.addEventListener('resize', handleViewportChange)
  window.visualViewport?.addEventListener('scroll', handleViewportChange)
  return () => {
   window.cancelAnimationFrame(initialFrame)
   window.removeEventListener('resize', handleViewportChange)
   window.removeEventListener('scroll', handleViewportChange, true)
   window.visualViewport?.removeEventListener('resize', handleViewportChange)
   window.visualViewport?.removeEventListener('scroll', handleViewportChange)
  }
 }, [isMobile, open, updatePosition])

 const revealActiveOption = useCallback(() => {
   const list = listRef.current
   const activeOption = list?.querySelector<HTMLElement>('[data-active="true"]')
   if (!list || !activeOption || !list.clientHeight) return

   const optionTop = activeOption.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop
   const optionBottom = optionTop + activeOption.offsetHeight
   let nextScrollTop = list.scrollTop
   if (optionTop < list.scrollTop) nextScrollTop = optionTop
   else if (optionBottom > list.scrollTop + list.clientHeight) nextScrollTop = optionBottom - list.clientHeight
   if (nextScrollTop !== list.scrollTop) list.scrollTop = nextScrollTop
 }, [])

 useEffect(() => {
  if (!open) return
  let secondFrame: number | null = null
  const firstFrame = window.requestAnimationFrame(() => {
   secondFrame = window.requestAnimationFrame(revealActiveOption)
  })
  return () => {
   window.cancelAnimationFrame(firstFrame)
   if (secondFrame !== null) window.cancelAnimationFrame(secondFrame)
  }
 }, [activeIndex, filteredStates, isMobile, open, position, revealActiveOption])

 return <div className="checkout-state-select">
  <input type="hidden" name="state" value={value}/>
  <button
   ref={triggerRef}
   id="checkout-state-trigger"
   className="checkout-state-trigger"
   type="button"
   aria-label={`State: ${value || 'Select State'}`}
   aria-haspopup="dialog"
   aria-expanded={open}
   aria-controls="checkout-state-dialog"
   onClick={() => open ? close() : openMenu()}
   onKeyDown={event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
     event.preventDefault()
     openMenu()
    } else if (event.key === 'Escape' && open) {
     event.preventDefault()
     close()
    }
   }}
  >
   <span className={value ? '' : 'is-placeholder'}>{value || 'Select State'}</span>
   <ChevronDown aria-hidden="true"/>
  </button>
  {open&&createPortal(
   <div
    className={`checkout-state-backdrop${isMobile ? ' is-mobile' : ''}`}
    style={isMobile && position ? { top: position.top, height: position.viewportHeight } : undefined}
    onPointerDown={event => {
     if (event.target === event.currentTarget) close()
    }}
   >
    <section
     id="checkout-state-dialog"
     className={`checkout-state-dialog${isMobile ? ' is-mobile' : ''}`}
     role="dialog"
     aria-label="Select State"
     aria-modal="true"
     style={position ? isMobile
      ? { width: position.width, maxHeight: position.maxHeight }
      : { left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight }
      : undefined}
    >
     <div className="checkout-state-mobile-heading">
      <h2>Select State</h2>
      <button type="button" aria-label="Close state selector" onClick={close}><X aria-hidden="true"/></button>
     </div>
     <div className="checkout-state-search">
      <Search aria-hidden="true"/>
      <input
       ref={searchRef}
       type="search"
       role="combobox"
       aria-label="Search state"
       aria-autocomplete="list"
       aria-expanded="true"
       aria-controls="checkout-state-options"
       aria-activedescendant={filteredStates[activeIndex] ? `checkout-state-option-${activeIndex}` : undefined}
       autoComplete="off"
       placeholder="Search state..."
       value={query}
       onChange={event => {
        setQuery(event.target.value)
        setActiveIndex(0)
       }}
       onKeyDown={handleSearchKeyDown}
      />
      <button className="checkout-state-desktop-close" type="button" aria-label="Close state selector" onClick={close}><X aria-hidden="true"/></button>
     </div>
     <div ref={listRef} id="checkout-state-options" className="checkout-state-options" role="listbox" aria-label="Indian states and union territories">
      {filteredStates.length ? filteredStates.map((state, index) => {
       const selected = state === value
       return <button
        id={`checkout-state-option-${index}`}
        key={state}
        type="button"
        role="option"
        aria-selected={selected}
        data-active={index === activeIndex}
        className={`checkout-state-option${selected ? ' is-selected' : ''}${index === activeIndex ? ' is-active' : ''}`}
        onMouseEnter={() => setActiveIndex(index)}
        onMouseDown={event => event.preventDefault()}
        onClick={() => selectState(state)}
       >
        <span>{state}</span>
        {selected&&<Check aria-hidden="true"/>}
       </button>
      }) : <p className="checkout-state-empty" role="status">No matching states found.</p>}
     </div>
    </section>
   </div>,
   document.body
  )}
 </div>
}
