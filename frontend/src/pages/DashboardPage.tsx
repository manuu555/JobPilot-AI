import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowRight, AlertCircle, Bell, ListChecks, CheckCircle2, Chrome, Play, Loader2, ShieldCheck, Zap, Clock } from 'lucide-react';
import {
  OverviewIcon,
  JobsIcon,
  TargetMatchIcon,
  SavedIcon,
  AppliedIcon,
  AssessmentIcon,
  InterviewsIcon,
} from '@/components/NavIcons';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress, Skeleton, EmptyState } from '@/components/ui/feedback';
import { JobCard } from '@/components/JobCard';
import { formatLabel, formatShortDate } from '@/lib/utils';
import type { Job, JobMatch } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { readRecentJobs } from '@/lib/recentJobs';

interface DashboardData {
  stats: {
    totalDiscoveredJobs: number;
    matchingJobs: number;
    savedJobs: number;
    applicationsSubmitted: number;
    assessments: number;
    interviews: number;
    profileCompletion: number;
    hasOnlyDemoData: boolean;
    demoJobCount: number;
  };
  statusCounts: Record<string, number>;
  recommendedJobs: Array<{ job: Job; match: JobMatch }>;
  recentJobs: Array<{ job: Job; match: JobMatch | null }>;
  upcomingInterviews: Array<{ _id: string; company: string; role: string; roundType: string; scheduledAt?: string }>;
  notifications: Array<{ _id: string; title: string; message: string; read: boolean; createdAt: string }>;
  aiRecommendations: string[];
}

export default function DashboardPage() {
  const { user } = useAuth();
  const recentViewed = readRecentJobs(user?.id || '');
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [launchingChrome, setLaunchingChrome] = useState(false);

  const { data: autopilotStatus } = useQuery({
    queryKey: ['autopilot-status'],
    queryFn: () =>
      api.get<{
        enabled: boolean;
        minMatchScore: number;
        dailyApplicationLimit: number;
        successfulToday: number;
        remainingToday: number;
        discoveryIntervalMinutes: number;
        jobsDiscovered: number;
        eligibleJobsCount: number;
        geminiConfigured: boolean;
        smtpEmailConfigured: boolean;
        nextScheduledRunAt?: string | null;
      }>('/autopilot/status'),
    refetchInterval: 15000,
  });

  const { data: browserState } = useQuery({
    queryKey: ['browser-apply-status'],
    queryFn: () =>
      api.get<{
        session: {
          running: boolean;
          currentIndex: number;
          totalJobs: number;
          currentStep: string;
        } | null;
      }>('/applications/browser-apply/status'),
    refetchInterval: 4000,
  });

  const launchChromeFromDashboard = async () => {
    setLaunchingChrome(true);
    try {
      await api.post('/applications/browser-apply', { autoSubmit: true });
      toast.success('Live Chrome Auto-Apply queue started!');
      qc.invalidateQueries({ queryKey: ['browser-apply-status'] });
      navigate('/automation');
    } catch (err: any) {
      toast.error(err.message || 'Could not start Chrome Auto-Apply');
    } finally {
      setLaunchingChrome(false);
    }
  };
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api.get<DashboardData>('/dashboard'),
  });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-24 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  const stats = data?.stats;
  const kpis = [
    { label: 'Verified Jobs', hint: 'India live boards', value: stats?.totalDiscoveredJobs ?? 0, Icon: JobsIcon, to: '/jobs' },
    { label: 'Eligible Roles', hint: 'Score ≥ 80%', value: stats?.matchingJobs ?? 0, Icon: TargetMatchIcon, to: '/jobs?eligibleOnly=true&sortBy=match' },
    { label: 'Saved Roles', hint: 'Bookmarked', value: stats?.savedJobs ?? 0, Icon: SavedIcon, to: '/saved' },
    { label: 'Applied', hint: 'Confirmed WEB', value: stats?.applicationsSubmitted ?? 0, Icon: AppliedIcon, to: '/applications' },
    { label: 'Assessments', hint: 'Active tests', value: stats?.assessments ?? 0, Icon: AssessmentIcon, to: '/applications?status=assessment' },
    { label: 'Interviews', hint: 'Prep rounds', value: stats?.interviews ?? 0, Icon: InterviewsIcon, to: '/interviews' },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3.5">
          <OverviewIcon className="h-11 w-11" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Career Overview</h1>
            <p className="text-sm text-muted-foreground">
              Live India openings, AI eligibility matches, and submitted applications.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link to="/automation">Auto-Apply</Link>
          </Button>
          <Button variant="outline" size="sm" asChild>
            <Link to="/resume">Resume</Link>
          </Button>
          <Button size="sm" asChild>
            <Link to="/jobs">
              Browse Jobs <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>
      </div>

      {recentViewed.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Recently viewed</CardTitle>
            <CardDescription>Pick up where you left off on this device.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recentViewed.map((job) => (
              <Link
                key={job.id}
                to={'/jobs/' + encodeURIComponent(job.id)}
                className="glass-pill group rounded-2xl p-3.5 transition-all hover:border-primary/45 hover:bg-primary/5 dark:hover:border-teal-300/40"
              >
                <p className="truncate font-semibold text-foreground transition-colors group-hover:text-primary">{job.title}</p>
                <p className="mt-1 truncate text-xs text-muted-foreground">{job.company} · {job.location}</p>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Transparent demo data notice */}
      {stats?.hasOnlyDemoData && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Development Sample Dataset Active ({stats.demoJobCount} clearly labelled sample jobs)</p>
            <p className="mt-0.5 text-xs opacity-90">
              No external Greenhouse, Lever, Ashby, or SmartRecruiters boards are connected yet. Admins can add real public job board APIs in{' '}
              <Link to="/admin" className="underline font-medium">Admin Console → Sources</Link>.
            </p>
          </div>
        </div>
      )}

      {/* KPI cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpis.map((k) => (
          <Link
            key={k.label}
            to={k.to}
            className="glass-card-3d group relative flex min-h-[118px] flex-col justify-between overflow-hidden rounded-[24px] p-4 before:pointer-events-none before:absolute before:inset-x-6 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-white/85 dark:before:via-teal-200/35 before:to-transparent"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-medium text-muted-foreground">{k.label}</span>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 scale-125 rounded-full bg-primary/25 blur-md opacity-0 transition-opacity duration-200 group-hover:opacity-100"
                />
                <k.Icon className="relative z-10 h-9 w-9 shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-110" />
              </div>
            </div>
            <div className="mt-2 flex items-end justify-between">
              <p className="text-2xl font-semibold tracking-tight text-foreground tabular-nums">{k.value}</p>
              <ArrowRight className="h-3.5 w-3.5 text-primary opacity-0 -translate-x-1 transition-all duration-200 group-hover:opacity-100 group-hover:translate-x-0" />
            </div>
          </Link>
        ))}
      </div>

      {/* Smart Auto-Apply Mission Control */}
      <Card className="border-primary/25 dark:border-teal-300/25">
        <CardContent className="pt-5 sm:pt-6">
          <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
            <div className="flex items-center gap-4 min-w-0">
              {/* 3D Orbital Daily Quota Ring */}
              <div className="relative hidden h-16 w-16 shrink-0 items-center justify-center sm:flex" aria-hidden="true">
                <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90 drop-shadow-[0_4px_12px_hsl(var(--primary)/0.35)]">
                  <circle cx="32" cy="32" r="26" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="5.5" />
                  <circle
                    cx="32"
                    cy="32"
                    r="26"
                    fill="none"
                    stroke="hsl(var(--primary))"
                    strokeWidth="5.5"
                    strokeLinecap="round"
                    strokeDasharray={163.36}
                    strokeDashoffset={
                      163.36 *
                      (1 -
                        Math.min(
                          1,
                          (autopilotStatus?.successfulToday ?? 0) /
                            Math.max(1, autopilotStatus?.dailyApplicationLimit ?? 20)
                        ))
                    }
                    className="transition-all duration-500"
                  />
                </svg>
                <span className="absolute text-xs font-semibold tabular-nums text-foreground">
                  {Math.min(
                    100,
                    Math.round(
                      ((autopilotStatus?.successfulToday ?? 0) /
                        Math.max(1, autopilotStatus?.dailyApplicationLimit ?? 20)) *
                        100
                    )
                  )}%
                </span>
              </div>
              <div className="space-y-1.5 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="glass-pill inline-flex items-center gap-1.5 rounded-full border-primary/30 px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {autopilotStatus?.enabled ? 'Armed' : 'Paused'}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    ≥{autopilotStatus?.minMatchScore ?? 80}% Match · {(autopilotStatus?.discoveryIntervalMinutes ?? 120) >= 60 ? `${Math.round((autopilotStatus?.discoveryIntervalMinutes ?? 120) / 60)}h` : `${autopilotStatus?.discoveryIntervalMinutes}m`} Sync · Gemini{' '}
                    {autopilotStatus?.geminiConfigured ? 'Live' : 'Offline'}
                  </span>
                  {autopilotStatus?.nextScheduledRunAt && (
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {new Date(autopilotStatus.nextScheduledRunAt).toLocaleTimeString('en-IN', {
                        timeZone: 'Asia/Kolkata',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      IST
                    </span>
                  )}
                </div>
                <p className="text-sm font-semibold text-foreground">
                  {autopilotStatus?.successfulToday ?? 0} / {autopilotStatus?.dailyApplicationLimit ?? 20} Sent Today
                  <span className="ml-2 font-normal text-muted-foreground">
                    ({autopilotStatus?.remainingToday ?? 20} left)
                  </span>
                </p>
                <div className="max-w-md pt-0.5">
                  <Progress
                    value={Math.min(
                      100,
                      Math.round(
                        ((autopilotStatus?.successfulToday ?? 0) /
                          Math.max(1, autopilotStatus?.dailyApplicationLimit ?? 20)) *
                          100
                      )
                    )}
                  />
                </div>
                {browserState?.session?.running && (
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                    ● Live Chrome Queue ({browserState.session.currentIndex}/
                    {browserState.session.totalJobs}): {browserState.session.currentStep}
                  </p>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button variant="outline" size="sm" asChild>
                <Link to="/jobs">
                  <Zap className="h-4 w-4 text-primary" /> Search & Auto-Apply
                </Link>
              </Button>
              {browserState?.session?.running ? (
                <Button size="sm" asChild>
                  <Link to="/automation">
                    <Chrome className="h-4 w-4" /> Monitor Chrome Queue
                  </Link>
                </Button>
              ) : (
                <Button size="sm" onClick={launchChromeFromDashboard} disabled={launchingChrome}>
                  {launchingChrome ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  Launch Chrome Auto-Apply
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Profile completion + AI recommendations */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle>Profile Completion</CardTitle>
              <Badge variant={(stats?.profileCompletion ?? 0) >= 80 ? 'success' : 'warning'}>
                {stats?.profileCompletion ?? 0}%
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Progress value={stats?.profileCompletion ?? 0} />
            <div className="flex gap-2">
              <Button variant="outline" size="sm" asChild className="flex-1">
                <Link to="/profile">Edit Profile</Link>
              </Button>
              <Button size="sm" asChild className="flex-1">
                <Link to="/onboarding">Onboarding</Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <ListChecks className="h-4 w-4 text-primary" /> Next Steps
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data?.aiRecommendations?.length ? (
              <ul className="space-y-2">
                {data.aiRecommendations.map((rec, i) => (
                  <li
                    key={i}
                    className="glass-pill flex items-start gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm text-foreground"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <span>{rec}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Your profile looks strong! Keep tracking new matching jobs.</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recommended jobs */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Top Eligible Matches</h2>
          <Button variant="ghost" size="sm" asChild>
            <Link to="/jobs?sortBy=match">View all</Link>
          </Button>
        </div>

        {data?.recommendedJobs?.length ? (
          <div className="grid gap-4 md:grid-cols-2">
            {data.recommendedJobs.slice(0, 4).map(({ job, match }) => (
              <JobCard key={job._id} job={{ ...job, match }} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={<TargetMatchIcon className="h-10 w-10" />}
            title="No high-confidence eligible matches yet"
            description="Complete your skills, graduation year, and job preferences so JobPilot can score open roles."
            action={<Button asChild><Link to="/profile">Complete Profile</Link></Button>}
          />
        )}
      </section>

      {/* Bottom grid: Application progress, Upcoming interviews, Notifications */}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Application Progress</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {Object.keys(data?.statusCounts || {}).length === 0 ? (
              <p className="text-sm text-muted-foreground">No tracked applications yet.</p>
            ) : (
              Object.entries(data!.statusCounts).map(([status, count]) => (
                <div key={status} className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{formatLabel(status)}</span>
                  <Badge variant="secondary">{count}</Badge>
                </div>
              ))
            )}
            <Button variant="outline" size="sm" asChild className="mt-2 w-full">
              <Link to="/applications">Open Tracker</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Upcoming Interviews</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data?.upcomingInterviews?.length ? (
              data.upcomingInterviews.map((iv) => (
                <div key={iv._id} className="glass-pill rounded-2xl p-3 text-sm">
                  <p className="font-semibold">{iv.company}</p>
                  <p className="text-xs text-muted-foreground">
                    {iv.role} · {formatLabel(iv.roundType)}
                  </p>
                  <p className="mt-1 text-xs text-primary">{formatShortDate(iv.scheduledAt)}</p>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">No interviews scheduled yet.</p>
            )}
            <Button variant="outline" size="sm" asChild className="mt-2 w-full">
              <Link to="/interviews">Open Interview Prep</Link>
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-4 w-4" /> Recent Notifications
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data?.notifications?.length ? (
              data.notifications.slice(0, 4).map((n) => (
                <div key={n._id} className="glass-pill rounded-2xl p-3 text-xs">
                  <p className="font-semibold text-foreground">{n.title}</p>
                  <p className="mt-0.5 text-muted-foreground line-clamp-2">{n.message}</p>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">You are all caught up.</p>
            )}
            <Button variant="outline" size="sm" asChild className="mt-2 w-full">
              <Link to="/notifications">View All</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
