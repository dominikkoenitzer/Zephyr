import * as React from "react"
import { Plus, Minus } from "lucide-react"
import { cn } from "../../lib/utils"
import { Button } from "./button"

/**
 * Stepper field: a text input between a minus and a plus button.
 *
 * The field has no visible text of its own, so the caller names it twice over:
 * `id` for the visible `<label htmlFor>` to point at, and `label` for the two
 * icon buttons, which hold nothing but an SVG and would otherwise announce as
 * "button". Without both, four of these in one dialog are indistinguishable.
 * `wrongText` is the sentence under the field after an entry that is no whole number.
 */
const CustomNumberInput = React.forwardRef(({
  className,
  value,
  onChange,
  min = 1,
  max = 120,
  step = 1,
  id,
  label,
  wrongText,
  ...props
}, ref) => {
  const [displayValue, setDisplayValue] = React.useState(value || min)
  // Stays after the old number is back, so the entry does not vanish without a word.
  // Counted, so the sentence of a second wrong entry is new text and is read out again.
  const [refused, setRefused] = React.useState(0)

  React.useEffect(() => {
    setDisplayValue(value || min)
  }, [value, min])

  // Whole minutes only: a separator, a sign or an empty field is not a number yet; spaces around it are.
  const isWhole = (text) => /^\s*\d+\s*$/.test(String(text))
  // What the field held when focus came in, put back when it is left without a whole number.
  const heldOnFocus = React.useRef(null)
  const current = isWhole(displayValue) ? Number(displayValue) : (value || min)

  const handleIncrement = () => {
    const newValue = Math.min(current + step, max)
    setDisplayValue(newValue)
    setRefused(0)
    onChange?.({ target: { value: newValue } })
  }

  const handleDecrement = () => {
    const newValue = Math.max(current - step, min)
    setDisplayValue(newValue)
    setRefused(0)
    onChange?.({ target: { value: newValue } })
  }

  const handleInputChange = (e) => {
    const inputValue = e.target.value
    // The text stays as typed, so a refused key is seen and never joins the digits around it.
    setDisplayValue(inputValue)
    setRefused(inputValue === '' || isWhole(inputValue) ? 0 : isWhole(displayValue) ? refused + 1 : refused || 1)
    if (!isWhole(inputValue) || Number(inputValue) < min) return
    const clampedValue = Math.min(Number(inputValue), max)
    // A space after the number stays too, or the next digit would join: "6 9" is not 69.
    if (!/\s$/.test(inputValue) || clampedValue !== Number(inputValue)) setDisplayValue(clampedValue)
    onChange?.({ target: { value: clampedValue } })
  }

  const handleBlur = () => {
    if (isWhole(displayValue)) {
      const clampedValue = Math.max(min, Math.min(Number(displayValue), max))
      setDisplayValue(clampedValue)
      if (clampedValue !== Number(displayValue)) onChange?.({ target: { value: clampedValue } })
      return
    }
    const heldValue = heldOnFocus.current ?? value
    if (heldValue >= min && heldValue !== value) {
      setDisplayValue(heldValue)
      onChange?.({ target: { value: heldValue } })
    } else {
      setDisplayValue(value || min)
    }
  }

  const row = (
    <div className={cn("flex items-center gap-2", className)}>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-11 w-11 shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:border-foreground/15 aria-disabled:hover:bg-card"
        onClick={handleDecrement}
        aria-disabled={displayValue <= min}
        aria-label={label ? `Decrease ${label}` : "Decrease value"}
      >
        <Minus className="h-4 w-4" />
      </Button>
      
      <div className="flex-1 min-w-0">
        <input
          type="text"
          id={id}
          ref={ref}
          value={displayValue}
          onChange={handleInputChange}
          onFocus={() => { heldOnFocus.current = value }}
          onBlur={handleBlur}
          aria-describedby={wrongText && id && refused > 0 && !isWhole(displayValue) ? `${id}-error` : undefined}
          aria-invalid={(displayValue !== '' && (!isWhole(displayValue) || Number(displayValue) < min)) || undefined}
          className={cn(
            "flex h-11 w-full rounded-2xl border-0 bg-accent px-3 max-[260px]:px-0 py-2 text-center text-[15px] supports-[-webkit-touch-callout:none]:text-base font-semibold tabular-nums focus-visible:bg-card focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
            className
          )}
          {...props}
        />
      </div>

      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-11 w-11 shrink-0 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:border-foreground/15 aria-disabled:hover:bg-card"
        onClick={handleIncrement}
        aria-disabled={displayValue >= max}
        aria-label={label ? `Increase ${label}` : "Increase value"}
      >
        <Plus className="h-4 w-4" />
      </Button>
    </div>
  )

  if (!wrongText) return row
  return (
    <div>
      {row}
      <p id={id && `${id}-error`} aria-live="polite" className="text-[13px] font-medium text-destructive-strong not-empty:mt-2">
        {refused > 0 && <span key={refused}>{wrongText}</span>}
      </p>
    </div>
  )
})

CustomNumberInput.displayName = "CustomNumberInput"

export { CustomNumberInput }

