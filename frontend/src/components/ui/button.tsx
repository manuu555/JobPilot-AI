import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'btn-3d font-semibold',
        secondary:
          'glass-pill text-foreground hover:border-primary/45 hover:bg-primary/10 dark:hover:border-teal-300/40 dark:hover:bg-teal-400/12',
        outline:
          'glass-pill text-foreground hover:border-primary/50 hover:text-primary dark:hover:border-teal-300/45 dark:hover:text-teal-200',
        ghost: 'hover:bg-foreground/10 dark:hover:bg-white/10 text-foreground',
        destructive:
          'bg-destructive text-destructive-foreground shadow-[0_8px_18px_-8px_rgba(220,38,38,0.55)] hover:opacity-95',
        accent: 'glass-pill border-primary/30 bg-primary/12 text-primary dark:border-teal-300/35 dark:bg-teal-400/15 dark:text-teal-200 hover:opacity-95',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-full px-3.5 text-xs',
        lg: 'h-11 rounded-full px-6 text-sm font-semibold',
        icon: 'h-9 w-9 rounded-full',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
