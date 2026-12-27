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
          ? 'border-[#4B82FF]/40 bg-[#4B82FF]/15 text-[#1E3F99] dark:border-[#70A0FF]/40 dark:bg-[#4B82FF]/22 dark:text-[#DCE3EF]'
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
    <div className="glass-card-3d group relative flex flex-col justify-between overflow-hidden rounded-[24px] p-5 before:pointer-events-none before:absolute before:inset-x-8 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-[#DCE3EF]/55 before:to-transparent">
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <CompanyLogo
                company={job.company}
                companyLogo={job.companyLogo}
                companyDomain={job.companyDomain}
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
                  <span className="truncate">{job.company}</span>
                  {job.verifiedSource !== false && !job.isDemo && (
                    <span
                      className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#303D59] dark:text-[#98A9C4]"
                      title="Verified directly from official company career board API"
                    >
                      <CheckCircle2 className="h-3 w-3" /> Verified
                    </span>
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
          {isFresher && (
            <Badge variant="default">
              <CheckCircle2 className="h-3 w-3" /> Fresher Eligible
            </Badge>
          )}
          {job.eligibleGraduationYears?.length > 0 && (
            <Badge variant="secondary">
              Batch {job.eligibleGraduationYears.join('/')}
            </Badge>
          )}
          {job.isDemo && <Badge variant="warning">Sample Data</Badge>}
        </div>

        {job.requiredSkills?.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {job.requiredSkills.slice(0, 5).map((sk) => {
              const matched = job.match?.matchingSkills?.includes(sk);
              return (
                <span
                  key={sk}
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-[11px] font-medium',
                    matched
                      ? 'border-[#536684]/45 bg-[#303D59]/15 text-[#111522] dark:border-[#DCE3EF]/40 dark:bg-[#536684]/40 dark:text-[#DCE3EF]'
                      : 'border-border/80 bg-[#DCE3EF]/60 text-[#303D59] dark:border-[#98A9C4]/25 dark:bg-[#1E263B]/80 dark:text-[#98A9C4]'
                  )}
                >
                  {sk}
                </span>
              );
            })}
            {job.requiredSkills.length > 5 && (
              <span className="rounded-full border border-border bg-foreground/5 dark:border-white/15 dark:bg-white/10 px-2.5 py-0.5 text-[11px] text-muted-foreground">
                +{job.requiredSkills.length - 5}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <CheckCircle2 className="h-3 w-3 text-[#303D59] dark:text-[#98A9C4]" />
          <span className="font-medium text-foreground/85">{job.sourceName}</span>
          <span className="opacity-60">· {job.sourceType}</span>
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
