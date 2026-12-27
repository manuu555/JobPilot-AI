import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default:
          'border-[#3B74EE]/30 bg-[#4B82FF]/12 text-[#1E3F99] dark:border-[#70A0FF]/35 dark:bg-[#4B82FF]/20 dark:text-[#DCE3EF]',
        secondary:
          'border-[#536684]/22 bg-[#DCE3EF]/80 text-[#1E263B] dark:border-[#98A9C4]/25 dark:bg-[#303D59]/75 dark:text-[#DCE3EF]',
        outline:
          'border-[#536684]/25 bg-white/80 text-[#1E263B] dark:border-[#98A9C4]/30 dark:bg-[#1E263B]/75 dark:text-[#DCE3EF]',
        success:
          'border-emerald-600/25 bg-emerald-500/12 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-200',
        warning:
          'border-amber-600/25 bg-amber-500/12 text-amber-800 dark:border-amber-400/35 dark:bg-amber-500/15 dark:text-amber-200',
        danger:
          'border-rose-600/25 bg-rose-500/12 text-rose-800 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200',
        violet:
          'border-[#4B82FF]/35 bg-[#303D59]/12 text-[#1E263B] dark:border-[#98A9C4]/40 dark:bg-[#4B82FF]/22 dark:text-[#DCE3EF]',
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
