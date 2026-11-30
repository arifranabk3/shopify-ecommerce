import * as React from "react"
import { cn } from "@/lib/utils"
import { RefreshCw } from "lucide-react"

export interface LoadingStateProps {
  message?: string;
  className?: string;
}

export function LoadingState({
  message = "Loading verified telemetry...",
  className
}: LoadingStateProps) {
  return (
    <div className={cn("flex h-48 flex-col items-center justify-center space-y-2.5", className)}>
      <RefreshCw className="h-5 w-5 text-primary animate-spin" />
      <span className="text-xs text-muted font-medium">{message}</span>
    </div>
  )
}
