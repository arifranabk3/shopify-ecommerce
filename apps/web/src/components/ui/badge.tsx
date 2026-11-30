import * as React from 'react';
import { cn } from '@/lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'outline';
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  return (
    <div
      className={cn(
        'inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-medium tracking-tight transition-colors select-none focus:outline-none focus:ring-2 focus:ring-primary/20',
        variant === 'default' && 'bg-primary/10 text-primary border border-primary/25',
        variant === 'success' && 'bg-emerald-50/80 text-emerald-800 border border-emerald-200/80',
        variant === 'warning' && 'bg-amber-50/80 text-amber-800 border border-amber-200/80',
        variant === 'danger' && 'bg-rose-50/80 text-rose-800 border border-rose-200/80',
        variant === 'outline' && 'text-text border border-border/80 bg-surface/60',
        className
      )}
      {...props}
    />
  );
}
