import React, { useMemo, useState } from 'react';
import { cn } from '@/lib/utils';

interface CompanyLogoProps {
  company: string;
  companyLogo?: string;
  companyDomain?: string;
  isDemo?: boolean;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'h-8 w-8 rounded-lg',
  md: 'h-11 w-11 rounded-xl',
  lg: 'h-14 w-14 rounded-2xl',
};

/**
 * Renders the employer's REAL official brand logo inside a frosted glass frame.
 * Fallback chain:
 *  1) Explicit verified companyLogo URL returned by API/backend
 *  2) Google high-res favicon API (128px) for companyDomain
 *  3) DuckDuckGo official domain icon API
 *  4) Clean monogram ONLY if all external logo hosts fail / offline
 */
export function CompanyLogo({
  company,
  companyLogo,
  companyDomain,
  isDemo = false,
  size = 'md',
  className,
}: CompanyLogoProps) {
  const [idx, setIdx] = useState(0);

  const candidates = useMemo(() => {
    if (isDemo) return [];
    const list: string[] = [];
    if (companyLogo && /^https?:\/\//i.test(companyLogo)) list.push(companyLogo);
    const domain = companyDomain?.trim();
    if (domain) {
      const gUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
      if (!list.includes(gUrl)) list.push(gUrl);
      const ddgUrl = `https://icons.duckduckgo.com/ip3/${encodeURIComponent(domain)}.ico`;
      if (!list.includes(ddgUrl)) list.push(ddgUrl);
    }
    return list;
  }, [companyLogo, companyDomain, isDemo]);

  const currentSrc = candidates[idx];

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden border border-slate-900/15 bg-white p-1.5 shadow-[0_6px_14px_-6px_rgba(15,23,42,0.28)] dark:border-white/25 dark:bg-white/95',
        SIZE_CLASSES[size],
        className
      )}
      title={company}
    >
      {currentSrc ? (
        <img
          src={currentSrc}
          alt={`${company} official logo`}
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-full w-full object-contain"
          onError={() => setIdx((i) => i + 1)}
        />
      ) : (
        <span className="text-xs font-extrabold tracking-tight text-slate-900">
          {company.slice(0, 2).toUpperCase()}
        </span>
      )}
    </div>
  );
}
