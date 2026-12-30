import * as React from "react"
import { createPortal } from "react-dom"
import { Calendar, ChevronLeft, ChevronRight, X } from "lucide-react"
import { cn } from "../../lib/utils"
import { Button } from "./button"

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"
]

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

const parseDateValue = (value) => {
  if (!value) return null
  const [year, month, day] = value.split("T")[0].split("-").map(Number)
  if (!year || !month || !day) return null
  const parsed = new Date(year, month - 1, day)
  return isNaN(parsed.getTime()) ? null : parsed
}

const formatDateForChange = (date) => {
  if (!date) return ""
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

const formatDisplayDate = (date) => {
  if (!date) return "Select date"
  const today = new Date()
  const tomorrow = new Date(today)
  tomorrow.setDate(tomorrow.getDate() + 1)

  if (date.toDateString() === today.toDateString()) return "Today"
  if (date.toDateString() === tomorrow.toDateString()) return "Tomorrow"

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: date.getFullYear() !== today.getFullYear() ? "numeric" : undefined,
  })
}

const buildCalendarGrid = (monthDate) => {
  const startOfMonth = new Date(monthDate.getFullYear(), monthDate.getMonth(), 1)
  const startOffset = startOfMonth.getDay()
  const firstVisibleDate = new Date(startOfMonth)
  firstVisibleDate.setDate(firstVisibleDate.getDate() - startOffset)

  const days = []
  for (let i = 0; i < 42; i++) {
    const day = new Date(firstVisibleDate)
    day.setDate(firstVisibleDate.getDate() + i)
    days.push({
      date: day,
      inCurrentMonth: day.getMonth() === monthDate.getMonth(),
    })
  }
  return days
}

const CalendarPicker = React.forwardRef(({ className, value, onChange, ...props }, ref) => {
  const rootRef = React.useRef(null)
  const triggerRef = React.useRef(null)
  const panelRef = React.useRef(null)
  const parsedInitial = parseDateValue(value)
  const [isOpen, setIsOpen] = React.useState(false)
  const [selectedDate, setSelectedDate] = React.useState(parsedInitial)
  const [currentMonth, setCurrentMonth] = React.useState(
    parsedInitial ? new Date(parsedInitial.getFullYear(), parsedInitial.getMonth(), 1) : new Date()
  )
  const [panelPosition, setPanelPosition] = React.useState({
    top: 0,
    left: 0,
    width: 360,
  })

  const days = React.useMemo(() => buildCalendarGrid(currentMonth), [currentMonth])

  const syncFromValue = React.useCallback(
    (newValue) => {
      const parsed = parseDateValue(newValue)
      setSelectedDate(parsed)
      setCurrentMonth(parsed ? new Date(parsed.getFullYear(), parsed.getMonth(), 1) : new Date())
    },
    []
  )

  React.useEffect(() => {
    syncFromValue(value)
  }, [value, syncFromValue])

  // While the panel is open it owns Escape and the focus. The listeners sit on
  // the window in the capture phase, ahead of a surrounding Radix dialog's own
  // document listeners: its Escape would close the whole dialog and lose the
  // edits, and its focus trap would pull focus back out of the panel, which is
  // portalled outside the dialog's element.
  React.useEffect(() => {
    if (!isOpen) return
    const trigger = triggerRef.current
    const inPanel = (node) => Boolean(node && panelRef.current?.contains(node))
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation()
        event.preventDefault()
        setIsOpen(false)
        return
      }
      // Tab goes round inside the panel, step by step: Safari passes over buttons,
      // and past the last control any browser would walk on to the page behind the
      // modal, which nothing else stops while the dialog's own trap stands aside.
      if (event.key !== "Tab" || !panelRef.current) return
      const controls = [...panelRef.current.querySelectorAll("button:not([disabled])")]
      if (!controls.length) return
      const at = controls.indexOf(document.activeElement)
      const next = event.shiftKey ? controls[at - 1] || controls[controls.length - 1] : controls[at + 1] || controls[0]
      event.stopPropagation()
      event.preventDefault()
      next.focus()
    }
    const handleFocusIn = (event) => {
      if (inPanel(event.target)) event.stopPropagation()
    }
    const handleFocusOut = (event) => {
      if (inPanel(event.relatedTarget)) event.stopPropagation()
    }
    window.addEventListener("keydown", handleKeyDown, true)
    window.addEventListener("focusin", handleFocusIn, true)
    window.addEventListener("focusout", handleFocusOut, true)
    // Into the panel, on the chosen day or else today, so the keyboard reaches it.
    panelRef.current?.querySelector("[data-start-focus]")?.focus()
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true)
      window.removeEventListener("focusin", handleFocusIn, true)
      window.removeEventListener("focusout", handleFocusOut, true)
      // The panel took the focus with it; hand it back to the trigger.
      if (!document.activeElement || document.activeElement === document.body) {
        trigger?.focus()
      }
    }
  }, [isOpen])

  const setCombinedRef = React.useCallback(
    (node) => {
      rootRef.current = node
      if (typeof ref === "function") {
        ref(node)
      } else if (ref) {
        ref.current = node
      }
    },
    [ref]
  )

  const updatePanelPosition = React.useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return

    const rect = triggerRef.current.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    const width = Math.min(360, viewportWidth - 16)

    let left = rect.left
    if (left + width > viewportWidth - 8) {
      left = viewportWidth - width - 8
    }
    left = Math.max(8, left)

    const estimatedHeight = 430
    let top = rect.bottom + 8
    if (top + estimatedHeight > viewportHeight - 8) {
      top = Math.max(8, rect.top - estimatedHeight - 8)
    }

    setPanelPosition({ top, left, width })
  }, [])

  React.useEffect(() => {
    if (!isOpen) return

    updatePanelPosition()

    const handleReposition = () => updatePanelPosition()
    window.addEventListener("resize", handleReposition)
    window.addEventListener("scroll", handleReposition, true)

    return () => {
      window.removeEventListener("resize", handleReposition)
      window.removeEventListener("scroll", handleReposition, true)
    }
  }, [isOpen, updatePanelPosition])

  const handleDateSelect = (date) => {
    const nextValue = formatDateForChange(date)
    setSelectedDate(date)
    setIsOpen(false)
    onChange?.({ target: { value: nextValue } })
  }

  const handleClear = () => {
    setSelectedDate(null)
    setIsOpen(false)
    onChange?.({ target: { value: "" } })
    // The clear button goes with the date; focus stays on the field it cleared.
    triggerRef.current?.focus()
  }

  // Arrows move a day or a week; a step out of the month turns the page, then focuses that day.
  const pendingFocusRef = React.useRef(null)
  React.useLayoutEffect(() => {
    const key = pendingFocusRef.current
    if (!key) return
    pendingFocusRef.current = null
    panelRef.current?.querySelector(`[data-date="${key}"]`)?.focus()
  }, [days])

  const handleGridKeyDown = (event) => {
    if (event.key === "Enter" && event.repeat) event.preventDefault()
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key]
    const from = parseDateValue(event.target.dataset?.date)
    if (!step || !from) return
    event.preventDefault()
    const target = new Date(from.getFullYear(), from.getMonth(), from.getDate() + step)
    const key = formatDateForChange(target)
    if (target.getMonth() !== currentMonth.getMonth() || target.getFullYear() !== currentMonth.getFullYear()) {
      pendingFocusRef.current = key
      setCurrentMonth(new Date(target.getFullYear(), target.getMonth(), 1))
      return
    }
    panelRef.current?.querySelector(`[data-date="${key}"]`)?.focus()
  }

  const goToMonth = (delta) => {
    setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + delta, 1))
  }

  const goToToday = () => {
    const today = new Date()
    const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate())
    setCurrentMonth(startOfToday)
    handleDateSelect(startOfToday)
  }

  const isToday = (date) => {
    const now = new Date()
    return date.toDateString() === now.toDateString()
  }

  const isSelected = (date) => {
    if (!selectedDate) return false
    return date.toDateString() === selectedDate.toDateString()
  }

  const handleTriggerKeyDown = (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      if (!event.repeat) openPicker()
    }
    if (event.key === "Escape") {
      setIsOpen(false)
    }
  }

  // Keyboard and click open alike, on the month whose day takes the focus.
  const openPicker = () => {
    if (!isOpen) {
      const base = selectedDate || new Date()
      setCurrentMonth(new Date(base.getFullYear(), base.getMonth(), 1))
    }
    setIsOpen((prev) => !prev)
  }

  return (
    <div className="relative" ref={setCombinedRef}>
      <div
        role="button"
        tabIndex={0}
        ref={triggerRef}
        onClick={openPicker}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className={cn(
          "flex h-11 w-full items-center gap-2 rounded-2xl bg-accent px-4 py-2 text-sm font-medium",
          "transition-colors hover:bg-accent/70 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
          // Room for the clear button, which overlays the trigger rather than
          // sitting inside it.
          selectedDate && "pr-11",
          className
        )}
        {...props}
      >
        <Calendar className="h-5 w-5 text-muted-foreground" />
        <span
          className={cn(
            "flex-1 text-left text-sm font-medium",
            selectedDate ? "text-foreground" : "text-muted-foreground"
          )}
        >
          {formatDisplayDate(selectedDate)}
        </span>
      </div>

      {/* A sibling of the trigger, not a child: `role="button"` is a leaf, so
          a focusable descendant is nested-interactive and the clear control
          would be swallowed by the trigger's name. */}
      {selectedDate && (
        <button
          type="button"
          onClick={handleClear}
          aria-label="Clear selected date"
          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      )}

      {/* Portalled to the body, which a modal Radix dialog sets to
          pointer-events: none; both layers opt back in, or a date inside the
          task editor cannot be clicked and the click closes the dialog. */}
      {isOpen && typeof document !== "undefined" && createPortal(
        <>
          <div
            className="pointer-events-auto fixed inset-0 z-40"
            aria-hidden="true"
            onClick={() => setIsOpen(false)}
          />
          <div
            ref={panelRef}
            role="dialog"
            aria-label="Choose a date"
            className="pointer-events-auto fixed z-50 max-h-[calc(100vh-1rem)] overflow-y-auto rounded-3xl bg-popover shadow-(--shadow-overlay)"
            style={{
              top: panelPosition.top,
              left: panelPosition.left,
              width: panelPosition.width,
            }}
          >
            <div className="flex items-center justify-between px-4 pt-4">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full"
                onClick={() => goToMonth(-1)}
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="text-sm font-semibold text-foreground">
                {MONTHS[currentMonth.getMonth()]} {currentMonth.getFullYear()}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 rounded-full"
                onClick={() => goToMonth(1)}
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            <div className="mt-4 px-4 pb-4">
              <div className="grid grid-cols-7 gap-1.5 text-[11px] font-medium text-muted-foreground">
                {DAYS.map((day) => (
                  <div key={day} className="text-center font-semibold">
                    {day}
                  </div>
                ))}
              </div>

              <div className="mt-2 grid grid-cols-7 gap-1.5" onKeyDown={handleGridKeyDown}>
                {days.map(({ date, inCurrentMonth }, place) => (
                  <button
                    type="button"
                    // By place: where a zone skipped a day, two cells hold the same instant.
                    key={place}
                    data-date={formatDateForChange(date)}
                    data-start-focus={(selectedDate ? isSelected(date) : isToday(date)) || undefined}
                    onClick={() => handleDateSelect(date)}
                    aria-label={date.toLocaleDateString(undefined, { dateStyle: "full" })}
                    aria-pressed={isSelected(date)}
                    aria-current={isToday(date) ? "date" : undefined}
                    className={cn(
                      "relative flex aspect-square items-center justify-center rounded-full text-sm font-semibold transition-all",
                      // Neighbouring months stay readable; a lighter weight sets them apart.
                      inCurrentMonth ? "text-foreground" : "font-normal text-muted-foreground",
                      "hover:bg-accent hover:text-accent-foreground",
                      isToday(date) && !isSelected(date) && "bg-primary/10 text-primary-strong",
                      isSelected(date) && "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90"
                    )}
                  >
                    {date.getDate()}
                    {isToday(date) && !isSelected(date) && (
                      <span className="absolute bottom-1 h-1.5 w-1.5 rounded-full bg-primary/70" />
                    )}
                  </button>
                ))}
              </div>

              <div className="mt-4 flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
                <Button variant="outline" size="sm" className="w-full sm:w-auto" onClick={goToToday}>
                  Today
                </Button>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="inline-flex h-2 w-2 rounded-full bg-primary/70" />
                  <span>Today</span>
                  {selectedDate && (
                    <>
                      <span className="inline-flex h-2 w-2 rounded-full bg-primary" />
                      <span>Selected</span>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>,
        document.body
      )}
    </div>
  )
})

CalendarPicker.displayName = "CalendarPicker"

export { CalendarPicker }

