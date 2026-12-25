import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default:
          'border-sky-600/25 bg-sky-500/15 text-sky-900 dark:border-sky-300/35 dark:bg-sky-400/15 dark:text-sky-100',
        secondary:
          'border-slate-900/15 bg-slate-900/10 text-slate-800 dark:border-white/20 dark:bg-white/10 dark:text-slate-100',
        outline:
          'border-slate-900/20 bg-white/55 text-slate-800 dark:border-white/25 dark:bg-white/5 dark:text-slate-100',
        success:
          'border-emerald-700/25 bg-emerald-500/15 text-emerald-900 dark:border-emerald-300/35 dark:bg-emerald-400/15 dark:text-emerald-100',
        warning:
          'border-amber-700/25 bg-amber-500/15 text-amber-900 dark:border-amber-300/35 dark:bg-amber-400/15 dark:text-amber-100',
        danger:
          'border-rose-700/25 bg-rose-500/15 text-rose-900 dark:border-rose-300/35 dark:bg-rose-400/15 dark:text-rose-100',
        violet:
          'border-indigo-700/25 bg-indigo-500/15 text-indigo-900 dark:border-indigo-300/35 dark:bg-indigo-400/15 dark:text-indigo-100',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
