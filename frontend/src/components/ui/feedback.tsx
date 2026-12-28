import React from 'react';
import { cn } from '@/lib/utils';

export function Progress({ value, className }: { value: number; className?: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn(
        'h-2.5 w-full overflow-hidden rounded-full border border-white/70 bg-slate-900/10 shadow-[inset_0_1px_2px_rgba(15,23,42,0.14)] dark:border-white/15 dark:bg-white/10 dark:shadow-[inset_0_1px_2px_rgba(0,0,0,0.45)]',
        className
      )}
    >
      <div
        className="h-full rounded-full bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-400 shadow-[0_0_10px_rgba(59,130,246,0.45)] dark:from-teal-500 dark:via-emerald-400 dark:to-cyan-300 dark:shadow-[0_0_12px_rgba(45,212,191,0.5)] transition-all duration-300"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'glass-pill animate-pulse rounded-2xl bg-white/40 dark:bg-white/10',
        className
      )}
    />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="glass-card-3d flex flex-col items-center justify-center rounded-[26px] border border-dashed border-border px-6 py-12 text-center">
      <div className="glass-icon-orb mb-3 h-12 w-12">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
