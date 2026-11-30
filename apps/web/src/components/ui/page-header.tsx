import * as React from "react"
import { cn } from "@/lib/utils"

export interface PageHeaderProps {
  title: string;
  description?: string;
  badge?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  badge,
  children,
  className
}: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col sm:flex-row sm:items-center justify-between gap-4", className)}>
      <div className="space-y-1">
        <div className="flex items-center space-x-2">
          <h1 className="text-xl font-bold tracking-tight text-text leading-tight">{title}</h1>
          {badge}
        </div>
        {description && (
          <p className="text-xs text-muted leading-relaxed">{description}</p>
        )}
      </div>
      {children && (
        <div className="flex items-center space-x-2 shrink-0">
          {children}
        </div>
      )}
    </div>
  )
}
