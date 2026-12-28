import React from 'react';
import { cn } from '@/lib/utils';

export type SapphireTone = 'obsidian' | 'indigo' | 'steel' | 'frost';

interface IconProps {
  className?: string;
}

interface SapphireIconOrbProps {
  children: React.ReactNode;
  className?: string;
  tone?: SapphireTone;
}

const TONE_CLASSES: Record<SapphireTone, string> = {
  obsidian: [
    'border-slate-900/20 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 text-slate-100',
    'shadow-[0_10px_22px_-10px_rgba(15,23,42,0.55),inset_0_1.2px_0_rgba(255,255,255,0.34)]',
    'dark:border-white/20 dark:from-slate-700/80 dark:via-slate-900 dark:to-black dark:text-slate-100',
  ].join(' '),
  indigo: [
    'border-blue-400/45 bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-700 text-white',
    'shadow-[0_10px_24px_-8px_rgba(37,99,235,0.48),inset_0_1.5px_0_rgba(255,255,255,0.55)]',
    'dark:border-teal-300/45 dark:from-teal-400/90 dark:via-teal-600/85 dark:to-slate-900 dark:text-white dark:shadow-[0_10px_24px_-8px_rgba(45,212,191,0.42),inset_0_1.5px_0_rgba(255,255,255,0.4)]',
  ].join(' '),
  steel: [
    'border-white/85 bg-gradient-to-br from-white via-sky-50 to-slate-200/90 text-slate-800',
    'shadow-[0_8px_20px_-10px_rgba(15,23,42,0.22),inset_0_1.5px_0_rgba(255,255,255,0.95)]',
    'dark:border-white/20 dark:from-slate-600/75 dark:via-slate-800/90 dark:to-slate-950 dark:text-teal-200',
  ].join(' '),
  frost: [
    'border-white/95 bg-gradient-to-br from-white via-white to-sky-100/85 text-blue-700',
    'shadow-[0_8px_20px_-10px_rgba(15,23,42,0.18),inset_0_1.5px_0_rgba(255,255,255,1)]',
    'dark:border-teal-200/30 dark:from-teal-400/20 dark:via-slate-800/90 dark:to-slate-950 dark:text-teal-200',
  ].join(' '),
};

/**
 * Dual-tone 3D hardware-glass orbital surface with reflective dome highlight
 * and crisp edge thickness aligned with Light Azure & Dark Smoked Crystal themes.
 */
export function SapphireIconOrb({
  children,
  className = 'h-9 w-9',
  tone = 'indigo',
}: SapphireIconOrbProps) {
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[13px] border backdrop-blur-md transition-all duration-200',
        'shadow-[0_10px_20px_-8px_rgba(15,23,42,0.35),inset_0_1.5px_0_rgba(255,255,255,0.72),inset_0_-2px_0_rgba(0,0,0,0.18)]',
        'dark:shadow-[0_12px_24px_-8px_rgba(0,0,0,0.82),inset_0_1.5px_0_rgba(255,255,255,0.32),inset_0_-2px_0_rgba(0,0,0,0.45)]',
        TONE_CLASSES[tone],
        className
      )}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-1 top-0.5 h-[44%] rounded-full bg-gradient-to-b from-white/45 to-transparent"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/25 dark:ring-white/15"
      />
      <span className="relative z-10 flex items-center justify-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.22)]">
        {children}
      </span>
    </span>
  );
}

export const OverviewIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="indigo">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <rect x="3.5" y="3.5" width="7.2" height="7.2" rx="2" fill="currentColor" fillOpacity="0.28" stroke="currentColor" strokeWidth="1.75" />
      <rect x="13.3" y="3.5" width="7.2" height="5.2" rx="1.8" stroke="currentColor" strokeWidth="1.75" />
      <rect x="13.3" y="11.3" width="7.2" height="9.2" rx="2" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.75" />
      <rect x="3.5" y="13.3" width="7.2" height="7.2" rx="2" stroke="currentColor" strokeWidth="1.75" />
    </svg>
  </SapphireIconOrb>
);

export const JobsIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="indigo">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <path d="M8.5 7V5.6C8.5 4.72 9.22 4 10.1 4H13.9C14.78 4 15.5 4.72 15.5 5.6V7" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <rect x="3.5" y="7" width="17" height="12.5" rx="2.6" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.75" />
      <path d="M3.5 11.8C7.8 13.4 16.2 13.4 20.5 11.8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="12" cy="12.5" r="1.3" fill="currentColor" />
    </svg>
  </SapphireIconOrb>
);

export const SavedIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="steel">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <path
        d="M6.5 4.5C6.5 3.95 6.95 3.5 7.5 3.5H16.5C17.05 3.5 17.5 3.95 17.5 4.5V20.2L12 16.6L6.5 20.2V4.5Z"
        fill="currentColor"
        fillOpacity="0.24"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M9.5 8.5H14.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  </SapphireIconOrb>
);

export const AppliedIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="obsidian">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <path
        d="M20.2 4.2L10.4 14M20.2 4.2L14.2 20.2L10.4 14L4 10.4L20.2 4.2Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </SapphireIconOrb>
);

export const AutoApplyIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="indigo">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeOpacity="0.42" strokeWidth="1.5" strokeDasharray="3 2.5" />
      <path
        d="M13 4.8L6.8 13.2H11.8L11 19.2L17.2 10.8H12.2L13 4.8Z"
        fill="currentColor"
        fillOpacity="0.3"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  </SapphireIconOrb>
);

export const ResumeIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="steel">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <path
        d="M7 3.8H14.2L18.2 7.8V19.2C18.2 19.75 17.75 20.2 17.2 20.2H7C6.45 20.2 6 19.75 6 19.2V4.8C6 4.25 6.45 3.8 7 3.8Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M13.8 3.8V8.2H18.2" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <path d="M9.2 12.2H14.8M9.2 15.8H13" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  </SapphireIconOrb>
);

export const CoverLetterIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="frost">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <rect x="4" y="4.5" width="16" height="15" rx="2.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.75" />
      <path d="M7.5 9.5H13.5M7.5 13H11.5M14.5 15.5L17.2 12.8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="17" cy="9" r="1.2" fill="currentColor" />
    </svg>
  </SapphireIconOrb>
);

export const InterviewsIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="indigo">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <path
        d="M5 6.5C5 5.4 5.9 4.5 7 4.5H17C18.1 4.5 19 5.4 19 6.5V14C19 15.1 18.1 16 17 16H11L6.8 19.5V16H7C5.9 16 5 15.1 5 14V6.5Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M9 9.5H15M9 12.5H12.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  </SapphireIconOrb>
);

export const ProfileIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="steel">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <circle cx="12" cy="8.5" r="3.4" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.75" />
      <path
        d="M5.5 19.2C6.4 15.8 8.9 14.3 12 14.3C15.1 14.3 17.6 15.8 18.5 19.2"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  </SapphireIconOrb>
);

export const ExtensionIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="obsidian">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <rect x="4.5" y="4.5" width="15" height="15" rx="3.2" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.75" />
      <circle cx="12" cy="12" r="3" fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.75" />
      <path d="M12 9H19.5M9.4 13.5L6.2 18.5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  </SapphireIconOrb>
);

export const AdminIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="obsidian">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <path
        d="M12 3.8L18.8 6.5V11.8C18.8 16.1 15.9 19.2 12 20.4C8.1 19.2 5.2 16.1 5.2 11.8V6.5L12 3.8Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      />
      <path d="M9.5 12L11.2 13.7L14.8 10" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  </SapphireIconOrb>
);

export const TargetMatchIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="indigo">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <circle cx="12" cy="12" r="7.8" stroke="currentColor" strokeWidth="1.7" />
      <circle cx="12" cy="12" r="4" fill="currentColor" fillOpacity="0.24" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" />
    </svg>
  </SapphireIconOrb>
);

export const AssessmentIcon = ({ className = 'h-7 w-7' }: IconProps) => (
  <SapphireIconOrb className={className} tone="frost">
    <svg viewBox="0 0 24 24" fill="none" className="h-[58%] w-[58%]" aria-hidden="true">
      <rect x="5" y="4.5" width="14" height="15.5" rx="2.5" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.75" />
      <path d="M8.8 10.5L11 12.7L15.4 8.3" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M8.5 16H15.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  </SapphireIconOrb>
);
