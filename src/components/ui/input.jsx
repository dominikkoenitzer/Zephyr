import * as React from "react"
import { cn } from "../../lib/utils"

const Input = React.forwardRef(({ className, type, ...props }, ref) => {
  // The iPhone zooms into a page whose focused field has letters under 16px; only its browsers know -webkit-touch-callout.
  return (
    <input
      type={type}
      className={cn(
        "flex h-11 w-full rounded-2xl border-0 bg-accent px-4 py-2 text-sm supports-[-webkit-touch-callout:none]:text-base font-medium file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:font-normal placeholder:text-muted-foreground focus-visible:bg-card focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      ref={ref}
      {...props}
    />
  )
})
Input.displayName = "Input"

export { Input }
