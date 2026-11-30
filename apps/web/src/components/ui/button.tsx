import * as React from "react"
import { cn } from "@/lib/utils"

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'outline' | 'ghost' | 'danger'
  size?: 'default' | 'sm' | 'lg' | 'icon'
  loading?: boolean
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', loading = false, disabled, children, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          "inline-flex items-center justify-center select-none font-medium text-xs tracking-tight transition-all duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-1 disabled:pointer-events-none disabled:opacity-50 disabled:active:scale-100",
          variant === 'default' && "bg-sidebar text-white shadow-sm hover:bg-[#1a1d19] active:bg-black",
          variant === 'primary' && "bg-primary text-white shadow-sm hover:opacity-90 active:opacity-100",
          variant === 'outline' && "border border-border/90 bg-surface text-text shadow-sm hover:bg-black/[0.03] hover:border-text/20",
          variant === 'ghost' && "text-muted hover:text-text hover:bg-black/[0.04]",
          variant === 'danger' && "bg-danger text-white shadow-sm hover:opacity-90 active:opacity-100",
          size === 'default' && "h-9 px-4 py-2 rounded-lg gap-2",
          size === 'sm' && "h-7.5 px-2.5 py-1 rounded-md text-[11px] gap-1.5",
          size === 'lg' && "h-11 px-6 py-2.5 rounded-lg text-sm gap-2.5",
          size === 'icon' && "h-9 w-9 p-0 rounded-lg",
          className
        )}
        {...props}
      >
        {loading && (
          <svg className="animate-spin -ml-0.5 h-3.5 w-3.5 text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
          </svg>
        )}
        {children}
      </button>
    )
  }
)
Button.displayName = "Button"
