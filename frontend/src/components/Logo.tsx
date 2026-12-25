import React from 'react';
import { useTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';

interface LogoProps {
  className?: string;
  /** 'full' shows official JP | JobPilot AI horizontal logo; 'mark' shows JP monogram only */
  variant?: 'full' | 'mark';
  /** Height size preset */
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Force dark-background (white ink) or light-background (obsidian ink) rendering */
  forceTone?: 'dark' | 'light';
}

const FULL_HEIGHT: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'h-7',
  md: 'h-9',
  lg: 'h-12',
  xl: 'h-16',
};

const MARK_SIZE: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'h-8 w-8',
  md: 'h-10 w-10',
  lg: 'h-14 w-14',
  xl: 'h-20 w-20',
};

export function Logo({
  className,
  variant = 'full',
  size = 'md',
  forceTone,
}: LogoProps) {
  const { theme } = useTheme();
  const isDarkSurface = forceTone ? forceTone === 'dark' : theme === 'dark';

  const src =
    variant === 'mark'
      ? isDarkSurface
        ? '/logo-mark-dark.png'
        : '/logo-mark-light.png'
      : isDarkSurface
      ? '/logo-full-dark.png'
      : '/logo-full-light.png';

  return (
    <span className={cn('inline-flex items-center select-none', className)}>
      <img
        src={src}
        alt="JobPilot AI — Find Jobs • Prepare Smart • Get Hired"
        draggable={false}
        className={cn(
          'w-auto object-contain drop-shadow-[0_2px_12px_rgba(77,163,235,0.22)] transition-opacity',
          variant === 'mark' ? MARK_SIZE[size] : FULL_HEIGHT[size]
        )}
      />
    </span>
  );
}
