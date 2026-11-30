import * as React from 'react';
import { AlertCircle, CheckCircle, Info, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'info' | 'success' | 'warning' | 'danger';
  title?: string;
}

export function Alert({ className, variant = 'info', title, children, ...props }: AlertProps) {
  const Icon = {
    info: Info,
    success: CheckCircle,
    warning: AlertCircle,
    danger: XCircle,
  }[variant];

  return (
    <div
      role="alert"
      className={cn(
        'relative w-full rounded-lg border p-4 text-xs flex gap-3 items-start',
        variant === 'info' && 'bg-blue-50/50 border-blue-200 text-blue-900',
        variant === 'success' && 'bg-green-50/50 border-green-200 text-green-900',
        variant === 'warning' && 'bg-amber-50/50 border-amber-200 text-amber-900',
        variant === 'danger' && 'bg-red-50/50 border-red-200 text-red-900',
        className
      )}
      {...props}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" />
      <div className="flex-1">
        {title && <h5 className="font-semibold mb-1 leading-none">{title}</h5>}
        <div className="leading-relaxed">{children}</div>
      </div>
    </div>
  );
}
