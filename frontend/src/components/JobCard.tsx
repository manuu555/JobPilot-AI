import React from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Briefcase, CheckCircle2, MapPin, AlertTriangle, Clock, ArrowUpRight, Bookmark, BookmarkCheck } from 'lucide-react';
import type { Job, ApplicationRecord } from '@/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { CompanyLogo } from '@/components/CompanyLogo';
import { cn, formatLabel, formatRelativeDate } from '@/lib/utils';

export function ApplicationStatusBadge({ status }: { status: ApplicationRecord['status'] }) {
  const variant =
    status === 'selected'
      ? 'success'
      : status === 'interview' || status === 'assessment'
      ? 'violet'
      : status === 'applied'
      ? 'default'
      : status === 'rejected' || status === 'withdrawn' || status === 'failed'
      ? 'danger'
      : status === 'pending_review' || status === 'ready_to_apply'
      ? 'warning'
      : 'secondary';
  return <Badge variant={variant}>{formatLabel(status)}</Badge>;
}

export function MatchScorePill({
  score,
  eligible,
}: {
  score: number;
  eligible: boolean;
}) {
  // career-ops inspired 1-5 fit rating + explicit verdict
  const rating = Math.max(1, Math.min(5, (score / 20))).toFixed(1);
  const verdict = !eligible
    ? 'Skip · Ineligible'
    : score >= 75
    ? 'Apply'
    : score >= 55
    ? 'Consider'
    : 'Review';

  return (
    <div
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold',
        !eligible
          ? 'border-rose-700/25 bg-rose-500/15 text-rose-900 dark:border-rose-300/35 dark:bg-rose-400/15 dark:text-rose-100'
          : score >= 75
          ? 'border-emerald-700/25 bg-emerald-500/15 text-emerald-900 dark:border-emerald-300/35 dark:bg-emerald-400/15 dark:text-emerald-100'
          : score >= 55
          ? 'border-primary/35 bg-primary/12 text-primary dark:border-teal-300/35 dark:bg-teal-400/15 dark:text-teal-200'
          : 'border-amber-700/25 bg-amber-500/15 text-amber-900 dark:border-amber-300/35 dark:bg-amber-400/15 dark:text-amber-100'
      )}
      title={eligible ? `${score}% match (${rating}/5) — Verdict: ${verdict}` : 'Not eligible — mandatory requirement failed'}
    >
      {eligible ? <BadgeCheck className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3 w-3" />}
      <span>{rating}/5</span>
      <span className="opacity-75">· {verdict}</span>
    </div>
  );
}

export function JobCard({
  job,
  onToggleSave,
  onApplyClick,
}: {
  job: Job;
  onToggleSave?: (job: Job) => void;
  onApplyClick?: (job: Job) => void;
}) {
  const isFresher =
    job.minExperienceYears <= 1 ||
    job.experienceLevel === 'fresher' ||
    job.experienceLevel === 'internship';

  return (
    <div className="glass-card-3d group relative flex flex-col justify-between overflow-hidden rounded-[26px] p-5 before:pointer-events-none before:absolute before:inset-x-8 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-white/85 dark:before:via-teal-200/35 before:to-transparent">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <CompanyLogo
                company={job.company}
                companyLogo={job.companyLogo}
                companyDomain={job.companyDomain}
                isDemo={job.isDemo}
                size="md"
              />
              <div className="min-w-0">
                <Link
                  to={`/jobs/${job._id}`}
                  className="line-clamp-1 text-base font-semibold text-foreground transition-colors group-hover:text-primary"
                >
                  {job.title}
                </Link>
                <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <span className="truncate">{job.company.replace(/\s*\[Sample\]\s*$/i, '')}</span>
                  {job.verifiedSource !== false && !job.isDemo && (
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0 text-primary"
                      aria-label="Verified career board"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
          {job.match && (
            <MatchScorePill score={job.match.score} eligible={job.match.eligible} />
          )}
        </div>

        <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5 text-primary/80" />
            {job.city}
          </span>
          <span className="inline-flex items-center gap-1">
            <Briefcase className="h-3.5 w-3.5 text-primary/80" />
            {formatLabel(job.employmentType)}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-primary/80" />
            {formatRelativeDate(job.postedDate)}
          </span>
          {job.salaryLabel && (
            <span className="font-semibold text-foreground">{job.salaryLabel}</span>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          <Badge variant="outline">{formatLabel(job.workMode)}</Badge>
          {(isFresher || job.eligibleGraduationYears?.length > 0) && (
            <Badge variant="default">
              <CheckCircle2 className="h-3 w-3" />
              {isFresher && job.eligibleGraduationYears?.length
                ? `Fresher · ${job.eligibleGraduationYears.join('/')}`
                : isFresher
                ? 'Fresher'
                : `Batch ${job.eligibleGraduationYears.join('/')}`}
            </Badge>
          )}
          {job.isDemo && <Badge variant="warning">Sample</Badge>}
        </div>

        {job.requiredSkills?.length > 0 && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {job.requiredSkills.slice(0, 3).map((sk) => {
              const matched = job.match?.matchingSkills?.includes(sk);
              return (
                <span
                  key={sk}
                  className={cn(
                    'rounded-full px-2.5 py-0.5 text-[11px] font-medium',
                    matched
                      ? 'bg-primary/12 text-primary'
                      : 'glass-pill text-muted-foreground'
                  )}
                >
                  {sk}
                </span>
              );
            })}
            {job.requiredSkills.length > 3 && (
              <span className="px-1 text-[11px] font-medium text-muted-foreground">
                +{job.requiredSkills.length - 3}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-3">
        <span className="text-[11px] font-medium text-muted-foreground">
          {job.isDemo ? 'Sample listing' : formatLabel(job.sourceType || job.sourceName)}
        </span>
        <div className="flex items-center gap-1.5">
          {onToggleSave && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => onToggleSave(job)}
              title={job.isSaved ? 'Remove bookmark' : 'Save job'}
            >
              {job.isSaved ? (
                <BookmarkCheck className="h-4 w-4 text-primary" />
              ) : (
                <Bookmark className="h-4 w-4" />
              )}
            </Button>
          )}
          <Button variant="outline" size="sm" asChild>
            <Link to={`/jobs/${job._id}`}>Details</Link>
          </Button>
          {onApplyClick ? (
            <Button size="sm" onClick={() => onApplyClick(job)}>
              Apply <ArrowUpRight className="h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button size="sm" asChild>
              <Link to={`/jobs/${job._id}?apply=true`}>
                Apply <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
