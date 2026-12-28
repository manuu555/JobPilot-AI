import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium backdrop-blur-sm transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]',
  {
    variants: {
      variant: {
        default:
          'border-primary/30 bg-primary/12 text-primary dark:border-teal-300/35 dark:bg-teal-400/15 dark:text-teal-200',
        secondary:
          'border-white/75 bg-white/65 text-slate-800 dark:border-white/15 dark:bg-white/10 dark:text-slate-100',
        outline:
          'border-slate-900/15 bg-white/70 text-slate-800 dark:border-white/20 dark:bg-slate-900/55 dark:text-slate-100',
        success:
          'border-emerald-600/30 bg-emerald-500/14 text-emerald-800 dark:border-emerald-300/35 dark:bg-emerald-400/15 dark:text-emerald-200',
        warning:
          'border-amber-600/30 bg-amber-500/14 text-amber-800 dark:border-amber-300/35 dark:bg-amber-400/15 dark:text-amber-200',
        danger:
          'border-rose-600/30 bg-rose-500/14 text-rose-800 dark:border-rose-300/35 dark:bg-rose-400/15 dark:text-rose-200',
        violet:
          'border-indigo-500/30 bg-indigo-500/12 text-indigo-800 dark:border-teal-300/35 dark:bg-teal-400/15 dark:text-teal-200',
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
