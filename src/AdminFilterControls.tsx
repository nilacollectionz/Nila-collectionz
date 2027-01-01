import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { getDateKeyInIst } from './date-filter-utils'
import './admin-filter-controls.css'

export type AdminFilterOption = { value: string; label: string }

type PopupPosition = { left: number; top: number; width: number; maxHeight: number }
type PopupSize = 'select' | 'calendar'

function usePopupPosition(open: boolean, triggerRef: RefObject<HTMLElement | null>, popupRef: RefObject<HTMLDivElement | null>, size: PopupSize) {
 const [position, setPosition] = useState<PopupPosition | null>(null)
 const updatePosition = useCallback(() => {
  const trigger = triggerRef.current
  const popup = popupRef.current
  if (!trigger || !popup) return
  const rect = trigger.getBoundingClientRect()
  const edge = 8
  const gap = 6
  const viewportWidth = document.documentElement.clientWidth
  const viewportHeight = window.innerHeight
  const width = size === 'calendar'
   ? Math.min(328, viewportWidth - edge * 2)
   : Math.min(Math.max(rect.width, 216), viewportWidth - edge * 2)
  const desiredHeight = Math.min(popup.scrollHeight || (size === 'calendar' ? 390 : 300), size === 'calendar' ? 440 : 340)
  const belowSpace = Math.max(0, viewportHeight - rect.bottom - gap - edge)
  const aboveSpace = Math.max(0, rect.top - gap - edge)
  const openAbove = belowSpace < desiredHeight && aboveSpace > belowSpace
  const availableSpace = Math.max(100, Math.min(desiredHeight, openAbove ? aboveSpace : belowSpace))
  const top = openAbove
   ? Math.max(edge, rect.top - availableSpace - gap)
   : Math.min(viewportHeight - availableSpace - edge, rect.bottom + gap)
  const left = Math.max(edge, Math.min(rect.left, viewportWidth - width - edge))
  const next = { left, top, width, maxHeight: availableSpace }
  setPosition(current => current && current.left === next.left && current.top === next.top && current.width === next.width && current.maxHeight === next.maxHeight ? current : next)
 }, [popupRef, size, triggerRef])

 useLayoutEffect(() => {
  if (!open) return
  updatePosition()
  const frame = window.requestAnimationFrame(updatePosition)
  window.addEventListener('resize', updatePosition)
  window.addEventListener('scroll', updatePosition, true)
  window.visualViewport?.addEventListener('resize', updatePosition)
  window.visualViewport?.addEventListener('scroll', updatePosition)
  return () => {
   window.cancelAnimationFrame(frame)
   window.removeEventListener('resize', updatePosition)
   window.removeEventListener('scroll', updatePosition, true)
   window.visualViewport?.removeEventListener('resize', updatePosition)
   window.visualViewport?.removeEventListener('scroll', updatePosition)
  }
 }, [open, updatePosition])

 return position
}

function useCloseOnOutside(open: boolean, triggerRef: RefObject<HTMLElement | null>, popupRef: RefObject<HTMLDivElement | null>, close: () => void) {
 useEffect(() => {
  if (!open) return
  const onPointerDown = (event: PointerEvent) => {
   const target = event.target
   if (!(target instanceof Node) || triggerRef.current?.contains(target) || popupRef.current?.contains(target)) return
   close()
  }
  document.addEventListener('pointerdown', onPointerDown)
  return () => document.removeEventListener('pointerdown', onPointerDown)
 }, [close, open, popupRef, triggerRef])
}

function parseDateKey(value: string) {
 const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
 if (!match) return null
 const year = Number(match[1])
 const month = Number(match[2]) - 1
 const day = Number(match[3])
 const date = new Date(Date.UTC(year, month, day))
 if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) return null
 return { year, month, day }
}

function dateKeyFromParts(year: number, month: number, day: number) {
 return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function displayDate(value: string) {
 const parsed = parseDateKey(value)
 return parsed ? `${String(parsed.day).padStart(2, '0')}-${String(parsed.month + 1).padStart(2, '0')}-${String(parsed.year).padStart(4, '0')}` : ''
}

function monthDate(year: number, month: number) {
 return new Date(Date.UTC(year, month, 1))
}

function calendarMonthLabel(year: number, month: number) {
 return new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(monthDate(year, month))
}

function clampDate(value: string, minDate?: string, maxDate?: string) {
 if (minDate && value < minDate) return minDate
 if (maxDate && value > maxDate) return maxDate
 return value
}

export function AdminFilterDatePicker({
 value,
 onChange,
 label,
 className = '',
 minDate,
 maxDate
}: {
 value: string
 onChange: (value: string) => void
 label: string
 className?: string
 minDate?: string
 maxDate?: string
}) {
 const today = getDateKeyInIst(new Date())
 const [open, setOpen] = useState(false)
 const [view, setView] = useState(() => parseDateKey(value || today) || { year: 2027, month: 0, day: 1 })
 const [activeDate, setActiveDate] = useState(value || today)
 const triggerRef = useRef<HTMLButtonElement>(null)
 const popupRef = useRef<HTMLDivElement>(null)
 const dayRefs = useRef(new Map<string, HTMLButtonElement>())
 const position = usePopupPosition(open, triggerRef, popupRef, 'calendar')
 const close = useCallback((restoreFocus = false) => {
  setOpen(false)
  if (restoreFocus) triggerRef.current?.focus()
 }, [])
 useCloseOnOutside(open, triggerRef, popupRef, () => close())

 const isSelectable = (date: string) => (!minDate || date >= minDate) && (!maxDate || date <= maxDate)
 const openCalendar = () => {
  const initialDate = clampDate(value || today, minDate, maxDate)
  const parsed = parseDateKey(initialDate) || parseDateKey(today) || { year: 2027, month: 0, day: 1 }
  setView(parsed)
  setActiveDate(dateKeyFromParts(parsed.year, parsed.month, parsed.day))
  setOpen(true)
 }
 const selectDate = (date: string) => {
  if (!isSelectable(date)) return
  onChange(date)
  close(true)
 }
 const changeMonth = (amount: number) => {
  const next = monthDate(view.year, view.month + amount)
  const year = next.getUTCFullYear()
  const month = next.getUTCMonth()
  const day = Math.min(parseDateKey(activeDate)?.day || 1, new Date(Date.UTC(year, month + 1, 0)).getUTCDate())
  const candidate = dateKeyFromParts(year, month, day)
  setView({ year, month, day: 1 })
  setActiveDate(candidate)
 }
 const moveActiveDate = (amount: number, unit: 'day' | 'month' | 'year') => {
  const current = parseDateKey(activeDate) || parseDateKey(today)
  if (!current) return
  let candidate: string
  if (unit === 'day') {
   const date = new Date(Date.UTC(current.year, current.month, current.day + amount))
   candidate = dateKeyFromParts(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  } else {
   const next = monthDate(current.year, current.month + (unit === 'year' ? amount * 12 : amount))
   const year = next.getUTCFullYear()
   const month = next.getUTCMonth()
   const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
   candidate = dateKeyFromParts(year, month, Math.min(current.day, daysInMonth))
  }
  candidate = clampDate(candidate, minDate, maxDate)
  const parsed = parseDateKey(candidate)
  if (!parsed) return
  setActiveDate(candidate)
  setView(parsed)
  window.requestAnimationFrame(() => dayRefs.current.get(candidate)?.focus())
 }
 const handleCalendarKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
  const focusedDate = (event.target as HTMLElement).getAttribute('data-date')
  if (!focusedDate) return
  if (event.key === 'ArrowLeft') { event.preventDefault(); moveActiveDate(-1, 'day') }
  else if (event.key === 'ArrowRight') { event.preventDefault(); moveActiveDate(1, 'day') }
  else if (event.key === 'ArrowUp') { event.preventDefault(); moveActiveDate(-7, 'day') }
  else if (event.key === 'ArrowDown') { event.preventDefault(); moveActiveDate(7, 'day') }
  else if (event.key === 'PageUp') { event.preventDefault(); moveActiveDate(-1, event.shiftKey ? 'year' : 'month') }
  else if (event.key === 'PageDown') { event.preventDefault(); moveActiveDate(1, event.shiftKey ? 'year' : 'month') }
  else if (event.key === 'Home' || event.key === 'End') {
   event.preventDefault()
   const current = parseDateKey(focusedDate)
   if (!current) return
   const dayOfWeek = new Date(Date.UTC(current.year, current.month, current.day)).getUTCDay()
   moveActiveDate(event.key === 'Home' ? -dayOfWeek : 6 - dayOfWeek, 'day')
  }
 }

 useEffect(() => {
  if (!open) return
  const frame = window.requestAnimationFrame(() => dayRefs.current.get(activeDate)?.focus())
  const onKeyDown = (event: KeyboardEvent) => {
   if (event.key !== 'Escape') return
   event.preventDefault()
   close(true)
  }
  document.addEventListener('keydown', onKeyDown)
  return () => {
   window.cancelAnimationFrame(frame)
   document.removeEventListener('keydown', onKeyDown)
  }
 }, [activeDate, close, open])

 const viewFirstDay = new Date(Date.UTC(view.year, view.month, 1)).getUTCDay()
 const daysInMonth = new Date(Date.UTC(view.year, view.month + 1, 0)).getUTCDate()
 const calendarDays = Array.from({ length: 42 }, (_, index) => {
  const day = index - viewFirstDay + 1
  return day >= 1 && day <= daysInMonth ? dateKeyFromParts(view.year, view.month, day) : ''
 })
 const todayIsSelectable = isSelectable(today)
 const popupStyle = position
  ? { position: 'fixed' as const, left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight }
  : { position: 'fixed' as const }

 return <div className={`admin-filter-date ${className}`}>
  <button
   ref={triggerRef}
   type="button"
   className="admin-filter-date-trigger"
   aria-label={`${label}${value ? `, ${displayDate(value)}` : ''}`}
   aria-haspopup="dialog"
   aria-expanded={open}
   onClick={() => open ? close() : openCalendar()}
   onKeyDown={event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
     event.preventDefault()
     openCalendar()
    }
   }}
  >
   <CalendarDays aria-hidden="true"/>
   <span className={value ? 'admin-filter-date-value' : 'admin-filter-date-placeholder'}>{value ? displayDate(value) : label}</span>
   <ChevronDown className={`admin-filter-chevron${open ? ' is-open' : ''}`} aria-hidden="true"/>
  </button>
  {createPortal(<div
   ref={popupRef}
   className={`admin-filter-popover admin-filter-calendar${open ? ' is-open' : ''}`}
   style={popupStyle}
   role="dialog"
   aria-label={`${label} calendar`}
   aria-hidden={!open}
   onKeyDown={handleCalendarKeyDown}
  >
   <div className="admin-filter-calendar-header">
    <button type="button" aria-label="Previous month" onClick={() => changeMonth(-1)}><ChevronLeft aria-hidden="true"/></button>
    <strong>{calendarMonthLabel(view.year, view.month)}</strong>
    <button type="button" aria-label="Next month" onClick={() => changeMonth(1)}><ChevronRight aria-hidden="true"/></button>
   </div>
   <div className="admin-filter-weekdays" aria-hidden="true">{['Su','Mo','Tu','We','Th','Fr','Sa'].map(day=><span key={day}>{day}</span>)}</div>
   <div className="admin-filter-calendar-grid" role="grid" aria-label={calendarMonthLabel(view.year, view.month)}>
    {calendarDays.map((date, index) => {
     if (!date) return <span className="admin-filter-calendar-empty" key={`empty-${index}`}/>
     const parsed = parseDateKey(date)
     const selected = date === value
     const isToday = date === today
     const disabled = !isSelectable(date)
     return <button
      key={date}
      ref={element => { if (element) dayRefs.current.set(date, element); else dayRefs.current.delete(date) }}
      type="button"
      className={`admin-filter-calendar-day${selected ? ' is-selected' : ''}${isToday ? ' is-today' : ''}`}
      data-date={date}
      tabIndex={date === activeDate && !disabled ? 0 : -1}
      aria-label={parsed ? displayDate(date) : date}
      aria-pressed={selected}
      aria-current={isToday ? 'date' : undefined}
      disabled={disabled}
      onClick={() => selectDate(date)}
     >{parsed?.day}</button>
    })}
   </div>
   <div className="admin-filter-calendar-footer">
    <button type="button" disabled={!todayIsSelectable} onClick={() => selectDate(today)}>Today</button>
    <button type="button" disabled={!value} onClick={() => { onChange(''); close(true) }}>Clear</button>
   </div>
  </div>, document.body)}
 </div>
}

export function AdminFilterDropdown({
 value,
 options,
 onChange,
 ariaLabel,
 icon,
 className = ''
}: {
 value: string
 options: AdminFilterOption[]
 onChange: (value: string) => void
 ariaLabel: string
 icon?: ReactNode
 className?: string
}) {
 const [open, setOpen] = useState(false)
 const [activeIndex, setActiveIndex] = useState(() => Math.max(0, options.findIndex(option => option.value === value)))
 const triggerRef = useRef<HTMLButtonElement>(null)
 const popupRef = useRef<HTMLDivElement>(null)
 const optionRefs = useRef<Array<HTMLButtonElement | null>>([])
 const typeahead = useRef('')
 const typeaheadTimer = useRef<number | null>(null)
 const position = usePopupPosition(open, triggerRef, popupRef, 'select')
 const selectedOption = options.find(option => option.value === value)
 const close = useCallback((restoreFocus = false) => {
  setOpen(false)
  if (restoreFocus) triggerRef.current?.focus()
 }, [])
 useCloseOnOutside(open, triggerRef, popupRef, () => close())

 const focusOption = (index: number) => {
  if (!options.length) return
  const nextIndex = Math.max(0, Math.min(index, options.length - 1))
  setActiveIndex(nextIndex)
  window.requestAnimationFrame(() => optionRefs.current[nextIndex]?.focus())
 }
 const openMenu = (index?: number) => {
  const selectedIndex = options.findIndex(option => option.value === value)
  setActiveIndex(index ?? Math.max(0, selectedIndex))
  setOpen(true)
 }
 const selectOption = (option: AdminFilterOption) => {
  onChange(option.value)
  close(true)
 }
 const handleOptionKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
  if (event.key === 'Escape') {
   event.preventDefault()
   close(true)
   return
  }
  if (event.key === 'Tab') {
   close()
   return
  }
  if (event.key === 'ArrowDown') { event.preventDefault(); focusOption((activeIndex + 1) % options.length); return }
  if (event.key === 'ArrowUp') { event.preventDefault(); focusOption((activeIndex - 1 + options.length) % options.length); return }
  if (event.key === 'Home') { event.preventDefault(); focusOption(0); return }
  if (event.key === 'End') { event.preventDefault(); focusOption(options.length - 1); return }
  if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return
  typeahead.current += event.key.toLocaleLowerCase()
  if (typeaheadTimer.current !== null) window.clearTimeout(typeaheadTimer.current)
  typeaheadTimer.current = window.setTimeout(() => { typeahead.current = '' }, 700)
  const search = typeahead.current
  const start = options.length ? (activeIndex + 1) % options.length : 0
  let matchIndex = -1
  for (let offset = 0; offset < options.length; offset++) {
   const index = (start + offset) % options.length
   if (options[index].label.toLocaleLowerCase().startsWith(search)) { matchIndex = index; break }
  }
  if (matchIndex >= 0) { event.preventDefault(); focusOption(matchIndex) }
 }

 useEffect(() => {
  if (!open || !options.length) return
  const frame = window.requestAnimationFrame(() => optionRefs.current[activeIndex]?.focus())
  return () => window.cancelAnimationFrame(frame)
 }, [activeIndex, open, options.length])
 useEffect(() => () => {
  if (typeaheadTimer.current !== null) window.clearTimeout(typeaheadTimer.current)
 }, [])

 const popupStyle = position
  ? { position: 'fixed' as const, left: position.left, top: position.top, width: position.width, maxHeight: position.maxHeight }
  : { position: 'fixed' as const }

 return <div className={`admin-filter-dropdown ${className}`}>
  <button
   ref={triggerRef}
   type="button"
   className="admin-filter-dropdown-trigger"
   aria-label={ariaLabel}
   aria-haspopup="listbox"
   aria-expanded={open}
   onClick={() => open ? close() : openMenu()}
   onKeyDown={event => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
     event.preventDefault()
     openMenu()
    }
   }}
  >
   {icon}
   <span className="admin-filter-dropdown-value">{selectedOption?.label || options[0]?.label || ''}</span>
   <ChevronDown className={`admin-filter-chevron${open ? ' is-open' : ''}`} aria-hidden="true"/>
  </button>
  {createPortal(<div
   ref={popupRef}
   className={`admin-filter-popover admin-filter-options${open ? ' is-open' : ''}`}
   style={popupStyle}
   role="listbox"
   aria-label={ariaLabel}
   aria-hidden={!open}
   onKeyDown={handleOptionKeyDown}
  >
   {options.map((option, index) => <button
    key={option.value}
    ref={element => { optionRefs.current[index] = element }}
    type="button"
    role="option"
    aria-selected={option.value === value}
    tabIndex={index === activeIndex ? 0 : -1}
    className="admin-filter-option"
    onMouseEnter={() => setActiveIndex(index)}
    onClick={() => selectOption(option)}
   >
    <span>{option.label}</span>
    {option.value === value && <Check aria-hidden="true"/>}
   </button>)}
  </div>, document.body)}
 </div>
}
