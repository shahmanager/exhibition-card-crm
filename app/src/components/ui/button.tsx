import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/**
 * The one button. Variants map to SPEC_DESIGN, and there is deliberately no second
 * accent colour — one accent per screen is what keeps four independently-built
 * surfaces looking like a single product.
 *
 * `size: capture` is the Collect Mode size: 64px minimum target, used standing and
 * one-handed in hall glare. Do not use it in Desk Mode.
 */
const button = cva(
  'inline-flex items-center justify-center gap-2 rounded-control font-medium ' +
    'transition-all duration-tap ease-out active:scale-[0.97] ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ' +
    'focus-visible:ring-offset-2 focus-visible:ring-offset-bg ' +
    'disabled:pointer-events-none disabled:opacity-40',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-accent-fg hover:bg-accent/90',
        secondary: 'bg-surface-2 text-text hover:bg-surface-2/70',
        ghost: 'text-text-muted hover:bg-surface-2 hover:text-text',
        success: 'bg-success text-white hover:bg-success/90',
        danger: 'bg-danger text-white hover:bg-danger/90',
      },
      size: {
        sm: 'h-9 px-3 text-label',
        md: 'h-12 px-4 text-body',
        capture: 'tap-target w-full rounded-capture px-6 text-card-title',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof button> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(button({ variant, size }), className)} {...props} />
  ),
);
Button.displayName = 'Button';
