import React from 'react';
import { cn } from '@/lib/utils';

interface LogoProps {
  className?: string;
  /** 'full' shows crisp JP | JobPilot AI vector wordmark; 'mark' shows JP arrow emblem only */
  variant?: 'full' | 'mark';
  /** Height size preset */
  size?: 'sm' | 'md' | 'lg' | 'xl';
  /** Optional tone override */
  forceTone?: 'dark' | 'light';
}

const MARK_SIZE: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'h-8 w-8',
  md: 'h-9 w-9',
  lg: 'h-12 w-12',
  xl: 'h-14 w-14',
};

const TEXT_SIZE: Record<NonNullable<LogoProps['size']>, { title: string; sub: string; pad: string }> = {
  sm: { title: 'text-[15px]', sub: 'text-[8.5px]', pad: 'gap-2.5' },
  md: { title: 'text-lg', sub: 'text-[9.5px]', pad: 'gap-3' },
  lg: { title: 'text-xl', sub: 'text-[10px]', pad: 'gap-3.5' },
  xl: { title: 'text-2xl', sub: 'text-[11px]', pad: 'gap-4' },
};

/**
 * Crisp high-DPI vector JobPilot AI brand emblem & wordmark aligned with
 * the #111522 -> #1E263B -> #303D59 -> #536684 -> #98A9C4 -> #DCE3EF Liquid Glass palette.
 */
export function Logo({
  className,
  variant = 'full',
  size = 'md',
  forceTone,
}: LogoProps) {
  const txtTone =
    forceTone === 'dark'
      ? 'text-[#DCE3EF]'
      : forceTone === 'light'
      ? 'text-[#111522]'
      : 'text-[#111522] dark:text-[#DCE3EF]';

  const subTone =
    forceTone === 'dark'
      ? 'text-[#98A9C4]'
      : forceTone === 'light'
      ? 'text-[#536684]'
      : 'text-[#536684] dark:text-[#98A9C4]';

  const sizes = TEXT_SIZE[size];

  const MarkSvg = (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[12px] border p-1.5',
        'border-[#536684]/35 bg-gradient-to-br from-[#FFFFFF] via-[#DCE3EF] to-[#98A9C4]/70 shadow-[0_8px_18px_-8px_rgba(17,21,34,0.28),inset_0_1px_0_rgba(255,255,255,0.95)]',
        'dark:border-[#98A9C4]/40 dark:bg-gradient-to-br dark:from-[#303D59] dark:via-[#1E263B] dark:to-[#111522] dark:shadow-[0_10px_22px_-8px_rgba(5,8,16,0.9),inset_0_1.2px_0_rgba(220,227,239,0.42)]',
        MARK_SIZE[size]
      )}
    >
      <svg viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" className="h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id="jpArrowGrad" x1="6" y1="30" x2="31" y2="5" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#536684" />
            <stop offset="55%" stopColor="#98A9C4" />
            <stop offset="100%" stopColor="#DCE3EF" />
          </linearGradient>
        </defs>
        {/* Swoosh orbit + paper jet tip matching official JP mark */}
        <path
          d="M5.5 23.5C7 29.8 14.5 31.5 21 26.8"
          stroke="url(#jpArrowGrad)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {/* Clean geometric JP monogram */}
        <path
          d="M11.5 11.5H18V20.5C18 23.2 16 25 13.3 25C11.4 25 10 24.1 9.2 22.8"
          stroke="currentColor"
          className={txtTone}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M19.5 24.5V11.5H24.2C26.7 11.5 28.4 13 28.4 15.4C28.4 17.8 26.7 19.3 24.2 19.3H19.5"
          stroke="currentColor"
          className={txtTone}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Forward pilot chevron */}
        <path
          d="M23.5 5.2L31.2 4.6L29.1 12.1L26.9 8.7L23.5 5.2Z"
          className="fill-blue-600 dark:fill-teal-400"
          stroke="#ffffff"
          strokeWidth="0.9"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );

  if (variant === 'mark') {
    return <span className={cn('inline-flex items-center select-none', className)}>{MarkSvg}</span>;
  }

  return (
    <span className={cn('inline-flex items-center select-none', sizes.pad, className)}>
      {MarkSvg}
      <span className="flex flex-col leading-none">
        <span className={cn('flex items-center gap-1.5 font-bold tracking-tight', sizes.title, txtTone)}>
          <span>JobPilot</span>
          <span className="rounded-md bg-gradient-to-b from-blue-500 to-blue-700 px-1.5 py-0.5 text-[0.72em] font-extrabold tracking-wide text-white shadow-sm dark:from-teal-400 dark:to-teal-600 dark:text-slate-950">
            AI
          </span>
        </span>
        <span className={cn('mt-1 font-semibold uppercase tracking-[0.14em] opacity-85', sizes.sub, subTone)}>
          Find Jobs · Apply Smart
        </span>
      </span>
    </span>
  );
}
