import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Chrome,
  ClipboardCheck,
  ExternalLink,
  MailCheck,
  Play,
  RotateCcw,
  XCircle,
  MessageSquareText,
  ShieldAlert,
  CheckCircle2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import { ApplicationStatusBadge } from '@/components/JobCard';
import { AppliedIcon } from '@/components/NavIcons';
import { CompanyLogo } from '@/components/CompanyLogo';
import { inferDomainForName } from '@/lib/logos';
import { formatLabel, formatShortDate } from '@/lib/utils';
import type { ApplicationRecord } from '@/types';

const STATUSES: ApplicationRecord['status'][] = [
  'saved',
  'ready_to_apply',
  'pending_review',
  'applied',
  'failed',
  'assessment',
  'interview',
  'selected',
  'rejected',
  'withdrawn',
];

const QUICK_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'applied', label: 'Applied' },
  { key: 'pending_review', label: 'Pending Review' },
  { key: 'otp_required', label: 'OTP Required' },
  { key: 'captcha_required', label: 'CAPTCHA Required' },
  { key: 'failed', label: 'Failed' },
];

export default function ApplicationsPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [statusFilter, setStatusFilter] = useState(params.get('filter') || params.get('status') || 'all');
  const [confirmDrafts, setConfirmDrafts] = useState<Record<string, string>>({});
  const [reviewApp, setReviewApp] = useState<ApplicationRecord | null>(null);
  const [reviewAnswers, setReviewAnswers] = useState<any[]>([]);
  const [loadingAnswers, setLoadingAnswers] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const qc = useQueryClient();

  const { data: analytics } = useQuery({
    queryKey: ['applications-analytics'],
    queryFn: () =>
      api.get<{
        funnel: { discovered: number; targetMatched: number; eligible80: number; prepared: number; applied: number; interviews: number; failed: number };
        topCompanies: Array<{ company: string; count: number }>;
        topSkillGaps: Array<{ skill: string; count: number }>;
      }>('/applications/analytics'),
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['applications'] });
    qc.invalidateQueries({ queryKey: ['applications-analytics'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const handleCleanupIneligible = async () => {
    if (!window.confirm('Remove ONLY unsubmitted pending_review drafts for senior/ineligible/non-target roles? Confirmed/applied records are NEVER touched.')) return;
    setCleaning(true);
    try {
      const res = await api.post<{ message: string }>('/applications/cleanup-ineligible', {});
      toast.success(res.message);
      refresh();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setCleaning(false);
    }
  };

  const saveConfirmation = async (app: ApplicationRecord) => {
    const ref = (confirmDrafts[app._id] || '').trim();
    if (!ref) {
      toast.error('Paste the confirmation ID or email subject from the company email.');
      return;
    }
    try {
      await api.patch(`/applications/${app._id}/status`, {
        status: 'applied',
        confirmationId: ref,
        note: 'Verified with real company confirmation email reference.',
      });
      toast.success(`Marked ${app.company} as Verified Applied!`);
      setConfirmDrafts((prev) => ({ ...prev, [app._id]: '' }));
      refresh();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const { data, isLoading } = useQuery({
    queryKey: ['applications', statusFilter],
    queryFn: () =>
      api.get<{ applications: ApplicationRecord[] }>(
        `/applications${statusFilter !== 'all' ? `?status=${statusFilter}` : ''}`
      ),
  });

  const handleStatusChange = async (id: string, status: ApplicationRecord['status']) => {
    try {
      await api.patch(`/applications/${id}/status`, { status });
      toast.success(`Status updated to ${formatLabel(status)}`);
      refresh();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleResume = async (app: ApplicationRecord) => {
    try {
      await api.post(`/applications/${app._id}/resume`, {});
      toast.success(`${app.company} resumed — ready to continue!`);
      refresh();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleApproveDeclaration = async (app: ApplicationRecord) => {
    try {
      await api.post(`/applications/${app._id}/approve-declaration`, { approved: true });
      toast.success(`Declaration confirmed for ${app.company}. Ready to submit.`);
      refresh();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleRetry = async (app: ApplicationRecord) => {
    try {
      await api.post(`/applications/${app._id}/retry`, {});
      toast.success(`${app.company} moved back to Ready to Apply.`);
      refresh();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleCancel = async (app: ApplicationRecord) => {
    if (!window.confirm(`Cancel application workflow for ${app.company} — ${app.jobTitle}?`)) return;
    try {
      await api.post(`/applications/${app._id}/cancel`, {});
      toast.success(`Workflow cancelled for ${app.company}.`);
      refresh();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const openReviewModal = async (app: ApplicationRecord) => {
    setReviewApp(app);
    setLoadingAnswers(true);
    try {
      const res = await api.get<{ answers: any[] }>(`/applications/answers?jobId=${app.jobId}`);
      setReviewAnswers(res.answers || []);
    } catch {
      setReviewAnswers([]);
    } finally {
      setLoadingAnswers(false);
    }
  };

  const saveReviewedAnswer = async (ans: any) => {
    try {
      await api.patch(`/applications/answers/${ans._id}`, { answer: ans.answer, approved: true });
      toast.success('Answer approved and saved!');
      setReviewAnswers((prev) =>
        prev.map((x) => (x._id === ans._id ? { ...x, approved: true } : x))
      );
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const pending = (data?.applications || []).filter((a) =>
    ['pending_review', 'ready_to_apply'].includes(a.status)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3.5">
          <AppliedIcon className="mt-0.5 h-11 w-11" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Applications</h1>
            <p className="text-sm text-muted-foreground">
              Track live workflows, complete OTP/CAPTCHA steps, review AI answers, retry failed attempts, and verify confirmations.
            </p>
          </div>
        </div>
        <Select
          className="w-full sm:w-52"
          value={STATUSES.includes(statusFilter as any) || statusFilter === 'all' ? statusFilter : 'all'}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{formatLabel(s)}</option>
          ))}
        </Select>
      </div>

      {/* AI Pipeline Analytics & Skill-Gap Intelligence */}
      {analytics?.funnel && (
        <div className="glass-panel rounded-[24px] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <Sparkles className="h-3.5 w-3.5 text-primary" /> Live Hiring Funnel &amp; Skill Intelligence
            </p>
            <Button size="sm" variant="outline" onClick={handleCleanupIneligible} disabled={cleaning}>
              <Trash2 className="h-3.5 w-3.5" />
              {cleaning ? 'Cleaning...' : 'Clean Ineligible Drafts'}
            </Button>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6 text-center text-xs">
            {[
              { label: 'Live Jobs', val: analytics.funnel.discovered },
              { label: 'Target Roles', val: analytics.funnel.targetMatched },
              { label: 'Eligible ≥80%', val: analytics.funnel.eligible80 },
              { label: 'Prepared', val: analytics.funnel.prepared },
              { label: 'Applied', val: analytics.funnel.applied },
              { label: 'Interviews', val: analytics.funnel.interviews },
            ].map((step) => (
              <div key={step.label} className="glass-pill rounded-2xl px-2 py-2">
                <p className="text-lg font-bold text-foreground">{step.val}</p>
                <p className="text-[10px] text-muted-foreground">{step.label}</p>
              </div>
            ))}
          </div>
          {(analytics.topSkillGaps?.length > 0 || analytics.topCompanies?.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-muted-foreground">
              {analytics.topCompanies?.length > 0 && (
                <span>
                  Top hiring:{' '}
                  <strong className="text-foreground">
                    {analytics.topCompanies.slice(0, 4).map((c) => `${c.company} (${c.count})`).join(' · ')}
                  </strong>
                </span>
              )}
              {analytics.topSkillGaps?.length > 0 && (
                <span>
                  Add to resume:{' '}
                  <strong className="text-primary">
                    {analytics.topSkillGaps.slice(0, 4).map((g) => g.skill).join(', ')}
                  </strong>
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Quick Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {QUICK_FILTERS.map((f) => {
          const active = statusFilter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              onClick={() => setStatusFilter(f.key)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
                active
                  ? 'border-primary/60 bg-primary/15 text-primary dark:border-teal-300/60 dark:bg-teal-400/20 dark:text-teal-100'
                  : 'border-border bg-foreground/5 text-muted-foreground hover:text-foreground dark:border-white/15 dark:bg-white/5'
              }`}
            >
              {f.label}
            </button>
          );
        })}
      </div>

      {/* Actionable Queue Banner */}
      {pending.length > 0 && statusFilter !== 'applied' && statusFilter !== 'failed' && (
        <div className="glass-panel flex flex-col justify-between gap-3 rounded-[24px] border-amber-500/35 p-4 text-xs sm:flex-row sm:items-center">
          <div>
            <p className="font-semibold text-amber-800 dark:text-amber-300">
              {pending.length} application{pending.length > 1 ? 's are' : ' is'} awaiting action or employer submission
            </p>
            <p className="mt-0.5 text-muted-foreground">
              Launch <strong>Live Chrome Auto-Apply</strong> to automatically fill, attach your verified PDF resume, and submit pending forms one by one.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <Button
              size="sm"
              onClick={async () => {
                try {
                  await api.post('/applications/browser-apply', {
                    jobId: pending[0].jobId,
                    autoSubmit: true,
                  });
                  toast.success(`Launched Chrome Auto-Apply for ${pending[0].company}!`);
                  navigate('/automation');
                } catch (err: any) {
                  toast.error(err.message || 'Could not launch Chrome Auto-Apply');
                }
              }}
            >
              <Chrome className="h-3.5 w-3.5" /> Auto-Apply ({pending[0].company})
            </Button>
            {pending.length > 1 && (
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    await api.post('/applications/browser-apply', { autoSubmit: true });
                    toast.success(`Started Live Chrome Queue (${pending.length} pending)!`);
                    navigate('/automation');
                  } catch (err: any) {
                    toast.error(err.message || 'Could not start Chrome queue');
                  }
                }}
              >
                <Play className="h-3.5 w-3.5 text-primary" /> Launch Chrome Queue ({pending.length})
              </Button>
            )}
          </div>
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : !data?.applications?.length ? (
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" />}
          title="No applications match this filter"
          description="Try switching filters or open any job to prepare answers and start tracking."
          action={<Button asChild><Link to="/jobs">Browse Jobs</Link></Button>}
        />
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs font-semibold text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Role & Company</th>
                  <th className="px-4 py-3">Workflow & Resume</th>
                  <th className="px-4 py-3">Match</th>
                  <th className="px-4 py-3">Confirmation ID</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.applications.map((app) => {
                  const isPausedAction =
                    app.pendingAction && app.pendingAction !== 'none';
                  const isTerminalApplied = ['applied', 'assessment', 'interview', 'selected'].includes(app.status);
                  return (
                    <tr key={app._id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <CompanyLogo
                            company={app.company}
                            companyLogo={app.companyLogo}
                            companyDomain={inferDomainForName(app.company, app.companyDomain)}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <Link to={`/jobs/${app.jobId}`} className="font-semibold text-foreground hover:text-primary line-clamp-1">
                              {app.jobTitle}
                            </Link>
                            <p className="text-xs text-muted-foreground">{app.company}</p>
                            {app.isDemo && <Badge variant="warning" className="mt-1">Sample</Badge>}
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground max-w-[240px]">
                        <p className="text-foreground/90">{formatLabel(app.method)} · {app.sourceName}</p>
                        {app.resumeVersion && (
                          <p className="text-[10px] text-emerald-700 dark:text-emerald-300/90 mt-0.5">
                            Resume {app.resumeVersion}
                            {app.resumeAttachVerified ? ' · verified' : ''}
                          </p>
                        )}
                        {isPausedAction && (
                          <p className="inline-flex items-center gap-1 text-[10px] font-semibold text-rose-700 dark:text-rose-300 mt-0.5">
                            <ShieldAlert className="h-3 w-3 shrink-0" />
                            {formatLabel(app.pendingAction!)}
                          </p>
                        )}
                        {app.savedFormState?.filledFields?.length ? (
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            Saved state: {app.savedFormState.filledFields.length} field(s)
                            {app.savedFormState.resumeAttached ? ' · resume attached' : ''}
                          </p>
                        ) : null}
                        {app.submissionError && (
                          <p className="text-[10px] text-rose-700 dark:text-rose-400 mt-0.5 line-clamp-2">{app.submissionError}</p>
                        )}
                        {app.needsReviewReason && app.status === 'pending_review' && (
                          <p className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5 line-clamp-2">{app.needsReviewReason}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {app.matchScore !== undefined ? (
                          <span className="font-semibold">{app.matchScore}%</span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {app.confirmationId ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                              <MailCheck className="h-3 w-3 shrink-0" />
                              {app.confirmationId}
                            </span>
                            <p className="text-[10px] text-emerald-700/80 dark:text-emerald-300/80">
                              Verified Employer Receipt
                            </p>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 min-w-[165px]">
                            <Input
                              className="h-7 px-2 text-[11px]"
                              placeholder="Company email ref..."
                              value={confirmDrafts[app._id] || ''}
                              onChange={(e) =>
                                setConfirmDrafts((prev) => ({ ...prev, [app._id]: e.target.value }))
                              }
                            />
                            <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={() => saveConfirmation(app)}>
                              Verify
                            </Button>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {formatShortDate(app.submittedAt || app.applicationDate || app.updatedAt)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="space-y-1">
                          <ApplicationStatusBadge status={app.status} />
                          <Select
                            className="h-7 text-xs min-w-[130px]"
                            value={app.status}
                            onChange={(e) => handleStatusChange(app._id, e.target.value as any)}
                          >
                            {STATUSES.map((s) => (
                              <option key={s} value={s}>{formatLabel(s)}</option>
                            ))}
                          </Select>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <Button size="sm" variant="ghost" title="Review prepared AI answers" onClick={() => openReviewModal(app)}>
                            <MessageSquareText className="h-3.5 w-3.5" />
                          </Button>
                          {app.pendingAction === 'legal_declaration' && !isTerminalApplied && (
                            <Button size="sm" variant="outline" onClick={() => handleApproveDeclaration(app)}>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                            </Button>
                          )}
                          {isPausedAction && app.pendingAction !== 'legal_declaration' && !isTerminalApplied && (
                            <Button size="sm" variant="outline" onClick={() => handleResume(app)}>
                              <Play className="h-3.5 w-3.5" /> Continue
                            </Button>
                          )}
                          {app.status === 'failed' && (
                            <Button size="sm" variant="outline" onClick={() => handleRetry(app)}>
                              <RotateCcw className="h-3.5 w-3.5" /> Retry
                            </Button>
                          )}
                          {!isTerminalApplied && app.status !== 'withdrawn' && (
                            <Button
                              size="sm"
                              variant="outline"
                              title="Open & auto-fill this exact job in Live Chrome"
                              onClick={async () => {
                                try {
                                  await api.post('/applications/browser-apply', {
                                    jobId: app.jobId,
                                    autoSubmit: true,
                                  });
                                  toast.success(`Launched Chrome Auto-Apply for ${app.company}`);
                                  navigate('/automation');
                                } catch (err: any) {
                                  toast.error(err.message || 'Could not launch Chrome Auto-Apply');
                                }
                              }}
                            >
                              <Chrome className="h-3.5 w-3.5 text-primary" /> Auto-Apply
                            </Button>
                          )}
                          {!isTerminalApplied && app.status !== 'withdrawn' && (
                            <Button size="sm" variant="ghost" title="Cancel workflow" onClick={() => handleCancel(app)}>
                              <XCircle className="h-3.5 w-3.5 text-destructive" />
                            </Button>
                          )}
                          <Button size="sm" variant={['pending_review', 'ready_to_apply'].includes(app.status) ? 'default' : 'outline'} asChild>
                            <a href={app.applyUrl} target="_blank" rel="noreferrer" title="Open real employer application form">
                              {['pending_review', 'ready_to_apply'].includes(app.status) ? 'Open' : 'Portal'}
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Review Answers Modal */}
      {reviewApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
          <Card className="glass-panel max-h-[85vh] w-full max-w-2xl overflow-y-auto">
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div>
                <CardTitle>Review Prepared Answers</CardTitle>
                <CardDescription>
                  {reviewApp.company} — {reviewApp.jobTitle}
                </CardDescription>
              </div>
              <Button size="sm" variant="ghost" onClick={() => setReviewApp(null)}>
                Close
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              {loadingAnswers ? (
                <p className="text-xs text-muted-foreground">Loading answers...</p>
              ) : reviewAnswers.length === 0 ? (
                <p className="text-xs text-muted-foreground">No saved AI answers for this application yet.</p>
              ) : (
                reviewAnswers.map((ans) => (
                  <div key={ans._id} className="space-y-2 rounded-2xl border border-border p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-foreground">{ans.question}</p>
                      <Badge variant={ans.approved ? 'success' : 'warning'}>
                        {ans.approved ? 'Approved' : 'Needs Review'}
                      </Badge>
                    </div>
                    <Textarea
                      rows={4}
                      value={ans.answer}
                      onChange={(e) =>
                        setReviewAnswers((prev) =>
                          prev.map((x) => (x._id === ans._id ? { ...x, answer: e.target.value, approved: false } : x))
                        )
                      }
                    />
                    <div className="flex justify-end">
                      <Button size="sm" onClick={() => saveReviewedAnswer(ans)}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> Save & Approve
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
