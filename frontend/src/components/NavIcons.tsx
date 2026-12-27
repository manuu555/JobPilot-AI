import React from 'react';
import { cn } from '@/lib/utils';

interface IconProps {
  className?: string;
}

/**
 * Custom Dual-Tone Hardware-Glass SVG Icons
 * Ink: #1E263B (Light) / #DCE3EF (Dark) + Electric Sapphire (#4B82FF / #70A0FF) luminous accent fills.
 */
function GlassBadgeFrame({
  className = 'h-8 w-8',
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[11px] border p-1.5 transition-transform duration-150',
        'border-[#536684]/25 bg-gradient-to-br from-[#FFFFFF] via-[#F2F6FC] to-[#DCE3EF] text-[#1E263B] shadow-[0_4px_10px_-4px_rgba(17,21,34,0.16),inset_0_1px_0_#FFFFFF]',
        'dark:border-[#98A9C4]/30 dark:bg-gradient-to-br dark:from-[#303D59] dark:via-[#1E263B] dark:to-[#111522] dark:text-[#DCE3EF] dark:shadow-[0_6px_14px_-6px_rgba(5,8,16,0.85),inset_0_1px_0_rgba(220,227,239,0.28)]',
        className
      )}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative h-full w-full"
        aria-hidden="true"
      >
        {children}
      </svg>
    </span>
  );
}

export function SapphireIconOrb({
  children,
  className,
  tone = 'indigo',
}: {
  children: React.ReactNode;
  className?: string;
  tone?: 'obsidian' | 'indigo' | 'steel' | 'frost';
}) {
  const toneClass =
    tone === 'obsidian'
      ? 'bg-gradient-to-br from-[#4B82FF]/25 via-[#1E263B] to-[#111522] text-[#DCE3EF] border-[#70A0FF]/40'
      : tone === 'frost'
      ? 'bg-gradient-to-br from-[#FFFFFF] to-[#DCE3EF] text-[#1E263B] border-[#536684]/30'
      : tone === 'steel'
      ? 'bg-gradient-to-br from-[#536684] to-[#303D59] text-[#FFFFFF] border-[#98A9C4]/45'
      : 'glass-icon-orb';

  return (
    <div
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-2xl border shadow-[0_6px_16px_-8px_rgba(17,21,34,0.45),inset_0_1px_0_rgba(220,227,239,0.42)]',
        toneClass,
        className
      )}
    >
      {children}
    </div>
  );
}

const ACCENT_FILL = 'text-[#3366E2] dark:text-[#669BFF]';

export const OverviewIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <rect x="3" y="3" width="8" height="9" rx="2.2" className={ACCENT_FILL} fill="currentColor" fillOpacity="0.32" stroke="currentColor" strokeWidth="1.75" />
    <rect x="13" y="3" width="8" height="5" rx="2" stroke="currentColor" strokeWidth="1.75" />
    <rect x="13" y="10" width="8" height="11" rx="2.2" className={ACCENT_FILL} fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.75" />
    <rect x="3" y="14" width="8" height="7" rx="2" stroke="currentColor" strokeWidth="1.75" />
  </GlassBadgeFrame>
);

export const JobsIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <circle cx="10.8" cy="10.8" r="6.5" className={ACCENT_FILL} fill="currentColor" fillOpacity="0.25" stroke="currentColor" strokeWidth="1.75" />
    <path d="M16 16l4.4 4.4" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    <path d="M8.6 10.8l1.6 1.6 3.1-3.1" className={ACCENT_FILL} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
  </GlassBadgeFrame>
);

export const SavedIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <path
      d="M6.5 4.5A2 2 0 0 1 8.5 2.5h7a2 2 0 0 1 2 2v16.2a.8.8 0 0 1-1.3.6L12 18l-4.2 3.3a.8.8 0 0 1-1.3-.6V4.5Z"
      className={ACCENT_FILL}
      fill="currentColor"
      fillOpacity="0.28"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path d="M9.5 8.5h5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
  </GlassBadgeFrame>
);

export const AppliedIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <path
      d="M20.5 3.5L14.2 20.5l-3.6-7-7-3.6L20.5 3.5Z"
      className={ACCENT_FILL}
      fill="currentColor"
      fillOpacity="0.3"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path d="M20.5 3.5L10.6 13.4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
  </GlassBadgeFrame>
);

export const AutoApplyIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <path
      d="M13.2 2.8L5.6 13h5.6l-1.4 8.2L18.4 11h-5.6l.4-8.2Z"
      className={ACCENT_FILL}
      fill="currentColor"
      fillOpacity="0.34"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
  </GlassBadgeFrame>
);

export const ResumeIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <path
      d="M6.5 3.5h7.2L18 7.8V20a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 20V5A1.5 1.5 0 0 1 6.5 3.5Z"
      className={ACCENT_FILL}
      fill="currentColor"
      fillOpacity="0.22"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path d="M13.5 3.5v4.5H18" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    <path d="M8.5 12h7M8.5 15.5h5" className={ACCENT_FILL} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
  </GlassBadgeFrame>
);

export const CoverLetterIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <rect x="3.5" y="5" width="17" height="14" rx="2.6" className={ACCENT_FILL} fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.75" />
    <path d="M4.5 7l7.5 5.4L19.5 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </GlassBadgeFrame>
);

export const InterviewsIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <path d="M3.5 9.2L12 5l8.5 4.2L12 13.4 3.5 9.2Z" className={ACCENT_FILL} fill="currentColor" fillOpacity="0.32" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
    <path d="M6.8 11v4.4c0 1.4 2.3 2.6 5.2 2.6s5.2-1.2 5.2-2.6V11" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    <path d="M20 10.5v5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
  </GlassBadgeFrame>
);

export const ProfileIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <circle cx="12" cy="8.5" r="3.6" className={ACCENT_FILL} fill="currentColor" fillOpacity="0.3" stroke="currentColor" strokeWidth="1.75" />
    <path
      d="M5 19.2c.8-3.1 3.6-4.7 7-4.7s6.2 1.6 7 4.7"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
    />
  </GlassBadgeFrame>
);

export const ExtensionIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <rect x="4" y="4" width="16" height="16" rx="3.2" className={ACCENT_FILL} fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.75" />
    <path d="M4 9.5h16" stroke="currentColor" strokeWidth="1.75" />
    <path d="M9.5 14l2 2 3.5-3.5" className={ACCENT_FILL} stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
  </GlassBadgeFrame>
);

export const AdminIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <path
      d="M12 3l7.2 3v5.4c0 4.4-3 8.1-7.2 9.6-4.2-1.5-7.2-5.2-7.2-9.6V6L12 3Z"
      className={ACCENT_FILL}
      fill="currentColor"
      fillOpacity="0.28"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
    />
    <path d="M9.5 12.2l1.8 1.8 3.6-3.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </GlassBadgeFrame>
);

export const TargetMatchIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <circle cx="12" cy="12" r="8" className={ACCENT_FILL} fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="12" cy="12" r="4.2" stroke="currentColor" strokeWidth="1.75" />
    <circle cx="12" cy="12" r="1.6" className={ACCENT_FILL} fill="currentColor" />
  </GlassBadgeFrame>
);

export const AssessmentIcon = ({ className }: IconProps) => (
  <GlassBadgeFrame className={className}>
    <rect x="4.5" y="4" width="15" height="16" rx="2.5" className={ACCENT_FILL} fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.75" />
    <path d="M8.5 9.5l1.5 1.5 3-3M8.5 15h7" className={ACCENT_FILL} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
  </GlassBadgeFrame>
);
