<<<<<<< Updated upstream
import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
=======
import React, { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
>>>>>>> Stashed changes
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  AlertTriangle,
  Chrome,
  ExternalLink,
  Loader2,
  Sparkles,
  ShieldCheck,
  MapPin,
  Briefcase,
  Calendar,
} from 'lucide-react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Progress, Skeleton } from '@/components/ui/feedback';
import { MatchScorePill } from '@/components/JobCard';
import { CompanyLogo } from '@/components/CompanyLogo';
import { formatLabel, formatShortDate } from '@/lib/utils';
import type { Job, JobMatch } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { recordRecentJob } from '@/lib/recentJobs';

export default function JobDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const qc = useQueryClient();
  const { user } = useAuth();

  const [prepOpen, setPrepOpen] = useState(searchParams.get('apply') === 'true');
  const [preparing, setPreparing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [autoApplyingChrome, setAutoApplyingChrome] = useState(false);
  const [prepData, setPrepData] = useState<any>(null);
  const [coverLetter, setCoverLetter] = useState('');
  const [candidateConfirmed, setCandidateConfirmed] = useState(false);
  const [externalConfirmId, setExternalConfirmId] = useState('');
  const [applyChannel, setApplyChannel] = useState<'external_redirect' | 'direct_email'>('external_redirect');
  const [recruiterEmail, setRecruiterEmail] = useState('');
  const [aiAnalysis, setAiAnalysis] = useState<any>(null);
  const [analyzingAi, setAnalyzingAi] = useState(false);
  const [outreachDraft, setOutreachDraft] = useState<{ subject: string; body: string; mode: string } | null>(null);
  const [draftingOutreach, setDraftingOutreach] = useState(false);

  const runGeminiJobAnalysis = async () => {
    if (!id) return;
    setAnalyzingAi(true);
    try {
      const res = await api.post('/applications/ai-analyze-job', { jobId: id });
      setAiAnalysis(res);
      toast.success(
        res.mode === 'google-gemini-live'
          ? 'Gemini Live analysis ready!'
          : 'Job fit analysis generated (connect Gemini for deeper insights).'
      );
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setAnalyzingAi(false);
    }
  };

  const handleAutoApplyInChrome = async () => {
    if (!id) return;
    setAutoApplyingChrome(true);
    try {
      await api.post('/applications/browser-apply', { jobId: id, autoSubmit: true });
      toast.success('Live Chrome Auto-Apply launched for this job!');
      qc.invalidateQueries({ queryKey: ['browser-apply-status'] });
      navigate('/automation');
    } catch (err: any) {
      toast.error(err.message || 'Could not launch Chrome Auto-Apply');
    } finally {
      setAutoApplyingChrome(false);
    }
  };

  const runFollowUpDraft = async () => {
    if (!id) return;
    setDraftingOutreach(true);
    try {
      const res = await api.post<{ subject: string; body: string; mode: string }>(
        '/applications/ai-followup-email',
        { jobId: id }
      );
      setOutreachDraft(res);
      toast.success(
        res.mode === 'google-gemini-live' ? 'Gemini outreach email drafted!' : 'Outreach draft generated.'
      );
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDraftingOutreach(false);
    }
  };

  const { data, isLoading } = useQuery({
    queryKey: ['job', id],
    queryFn: () => api.get<{ job: Job; match: JobMatch | null; isSaved: boolean }>(`/jobs/${id}`),
    enabled: Boolean(id),
  });

  useEffect(() => {
    if (user?.id && data?.job) {
      const job = data.job;
      recordRecentJob(user.id, { id: job._id, title: job.title, company: job.company, location: job.location });
    }
  }, [user?.id, data?.job]);

  const handlePrepare = async () => {
    if (!id) return;
    setPrepOpen(true);
    setPreparing(true);
    try {
      const res = await api.post('/applications/prepare', { jobId: id });
      setPrepData(res);
      setCoverLetter(res.answers?.[0]?.answer || '');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setPreparing(false);
    }
  };

  const handleSubmit = async () => {
    if (!id) return;
    if (!candidateConfirmed) {
      toast.error('Please tick the review confirmation checkbox before continuing.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post('/applications/submit', {
        jobId: id,
        method:
          applyChannel === 'direct_email'
            ? 'direct_email'
            : prepData?.modeInfo?.supportsApiSubmission
            ? 'review_and_apply'
            : 'external_redirect',
        candidateConfirmed: true,
        coverLetter,
        recruiterEmail: applyChannel === 'direct_email' ? recruiterEmail : undefined,
        externalConfirmationId: externalConfirmId || undefined,
      });
      const app = res.application;
      if (app.confirmationId) {
        toast.success(`Application confirmed! ID: ${app.confirmationId}`);
      } else {
        toast.success(
          res.dispatchNote ||
            'Saved as Ready to Apply. Submit on the employer portal and enter your confirmation ID.'
        );
      }
      setPrepOpen(false);
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleSave = async () => {
    if (!data?.job) return;
    try {
      if (data.isSaved) {
        await api.del(`/jobs/saved/${data.job._id}`);
        toast.success('Removed bookmark');
      } else {
        await api.post('/jobs/saved', { jobId: data.job._id });
        toast.success('Saved job');
      }
      qc.invalidateQueries({ queryKey: ['job', id] });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  if (isLoading) return <Skeleton className="h-96 w-full" />;
  if (!data?.job) return <p className="text-muted-foreground">Job not found.</p>;

  const { job, match, isSaved } = data;
  const breakdownRows = match
    ? [
        { label: 'Technical Skills', val: match.breakdown.technicalSkills, max: 30 },
        { label: 'Education & Degree', val: match.breakdown.education, max: 20 },
        { label: 'Fresher Eligibility', val: match.breakdown.fresherEligibility, max: 20 },
        { label: 'Role Relevance', val: match.breakdown.roleRelevance, max: 15 },
        { label: 'Location & Work Mode', val: match.breakdown.locationWorkMode, max: 10 },
        { label: 'Other Preferences', val: match.breakdown.otherPreferences, max: 5 },
      ]
    : [];

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild>
        <Link to="/jobs">
          <ArrowLeft className="h-4 w-4" /> Back to Jobs
        </Link>
      </Button>

      {/* Header Card */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
            <div>
              <div className="flex items-start gap-4">
                <CompanyLogo
                  company={job.company}
                  companyLogo={job.companyLogo}
                  companyDomain={job.companyDomain}
                  size="lg"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-bold tracking-tight">{job.title}</h1>
                    {job.isDemo && <Badge variant="warning">Sample Data</Badge>}
                    {!job.isDemo && (
                      <Badge variant="success">
                        <CheckCircle2 className="h-3 w-3" /> Verified Official Posting
                      </Badge>
                    )}
                    {match && <MatchScorePill score={match.score} eligible={match.eligible} />}
                  </div>
                  <p className="mt-1 text-base font-medium text-muted-foreground">{job.company}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {job.location} ({formatLabel(job.workMode)})</span>
                <span className="inline-flex items-center gap-1"><Briefcase className="h-3.5 w-3.5" /> {formatLabel(job.employmentType)}</span>
                <span className="inline-flex items-center gap-1"><Calendar className="h-3.5 w-3.5" /> Deadline: {formatShortDate(job.applicationDeadline)}</span>
                {job.salaryLabel && <span className="font-semibold text-foreground">{job.salaryLabel}</span>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {job.eligibleGraduationYears?.length > 0 && (
                  <Badge variant="secondary">Batches: {job.eligibleGraduationYears.join(', ')}</Badge>
                )}
                {job.requiredDegree && <Badge variant="outline">Degree: {job.requiredDegree}</Badge>}
                <Badge variant="outline">Min Exp: {job.minExperienceYears} yrs</Badge>
                <Badge variant="outline">Source: {job.sourceName}</Badge>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 shrink-0">
              <Button variant="outline" onClick={handleToggleSave}>
                {isSaved ? <BookmarkCheck className="h-4 w-4 text-primary" /> : <Bookmark className="h-4 w-4" />}
                {isSaved ? 'Saved' : 'Save'}
              </Button>
              <Button variant="outline" asChild>
                <a href={job.originalUrl} target="_blank" rel="noreferrer">
                  Original Listing <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
              <Button variant="outline" onClick={handlePrepare}>
                <Sparkles className="h-4 w-4" /> Review & Apply
              </Button>
              <Button onClick={handleAutoApplyInChrome} disabled={autoApplyingChrome}>
                {autoApplyingChrome ? <Loader2 className="h-4 w-4 animate-spin" /> : <Chrome className="h-4 w-4" />}
                {autoApplyingChrome ? 'Launching Chrome...' : 'Auto-Apply in Chrome'}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Review & Apply Preparation Panel */}
      {prepOpen && (
        <Card className="border-primary/40 shadow-md">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" /> Mode 1: Review & Apply Package
            </CardTitle>
            <CardDescription>
              {prepData?.modeInfo?.note || 'Checking eligibility, duplicate status, and mapping profile fields...'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            {preparing ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Preparing application fields and truthful answers...
              </div>
            ) : prepData ? (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  {prepData.mappedFields.map((f: any) => (
                    <div key={f.field} className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-xs">
                      <span className="text-muted-foreground">{f.field}</span>
                      <span className={f.valid ? 'font-medium text-foreground truncate max-w-[180px]' : 'text-amber-600'}>
                        {f.value || 'Missing'}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <Label>Draft Cover Letter (edit and verify every word)</Label>
                  <Textarea
                    rows={7}
                    value={coverLetter}
                    onChange={(e) => setCoverLetter(e.target.value)}
                  />
                </div>

                {!job.isDemo && (
                  <div className="space-y-3 rounded-2xl border border-border bg-foreground/5 dark:bg-white/5 p-3.5">
                    <Label>Real Application Delivery Channel</Label>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant={applyChannel === 'external_redirect' ? 'default' : 'outline'}
                        onClick={() => setApplyChannel('external_redirect')}
                      >
                        Official Employer Portal
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={applyChannel === 'direct_email' ? 'default' : 'outline'}
                        onClick={() => setApplyChannel('direct_email')}
                      >
                        Send Real Email (SMTP + Resume)
                      </Button>
                    </div>

                    {applyChannel === 'direct_email' ? (
                      <div className="space-y-1.5">
                        <Label>Recruiter / Careers Email Address</Label>
                        <Input
                          type="email"
                          placeholder="careers@company.com"
                          value={recruiterEmail}
                          onChange={(e) => setRecruiterEmail(e.target.value)}
                        />
                        <p className="text-[11px] text-muted-foreground">
                          Sends a real email with your cover letter and primary uploaded resume attached via configured SMTP (<code>backend/.env</code>). Stores the real SMTP Message-ID as proof.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button type="button" size="sm" variant="outline" asChild>
                            <a href={job.applyUrl} target="_blank" rel="noreferrer">
                              Open Real Employer Form <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              navigator.clipboard.writeText(coverLetter);
                              toast.success('Cover letter copied!');
                            }}
                          >
                            Copy Cover Letter
                          </Button>
                        </div>
                        <div className="space-y-1">
                          <Label>Real Confirmation ID (paste after submitting on employer site)</Label>
                          <Input
                            placeholder="e.g. GH-1234567 or confirmation ref"
                            value={externalConfirmId}
                            onChange={(e) => setExternalConfirmId(e.target.value)}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <label className="flex items-start gap-2.5 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={candidateConfirmed}
                    onChange={(e) => setCandidateConfirmed(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    I have reviewed all mapped profile details and answers above and confirm they are truthful and accurate.
                  </span>
                </label>

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setPrepOpen(false)}>Cancel</Button>
                  <Button onClick={handleSubmit} disabled={submitting}>
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    {job.isDemo
                      ? 'Confirm Sandbox Submission'
                      : applyChannel === 'direct_email'
                      ? 'Send Real Email Application'
                      : externalConfirmId
                      ? 'Mark Applied (Verified ID)'
                      : 'Save as Ready to Apply'}
                  </Button>
                </div>
              </>
            ) : null}
          </CardContent>
        </Card>
      )}

      {/* Main Content Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Job Description</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="whitespace-pre-line text-sm leading-relaxed text-foreground/90">
                {job.description}
              </p>
              <div>
                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Required Skills
                </h4>
                <div className="flex flex-wrap gap-2">
                  {job.requiredSkills.map((sk) => (
                    <Badge
                      key={sk}
                      variant={match?.matchingSkills?.includes(sk) ? 'success' : 'outline'}
                    >
                      {sk}
                    </Badge>
                  ))}
                </div>
              </div>
              {job.preferredSkills?.length > 0 && (
                <div>
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Preferred Skills
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {job.preferredSkills.map((sk) => (
                      <Badge key={sk} variant="secondary">{sk}</Badge>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Advanced Gemini AI Job Co-Pilot */}
          <Card>
            <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary" /> Gemini AI Job Co-Pilot
                </CardTitle>
                <CardDescription>
                  Get a live AI fit verdict, tailored resume bullets (strictly truthful), and a recruiter outreach email.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={runGeminiJobAnalysis} disabled={analyzingAi}>
                  {analyzingAi ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  {aiAnalysis ? 'Re-Analyze Fit' : 'Analyze Fit + Bullets'}
                </Button>
                <Button size="sm" variant="outline" onClick={runFollowUpDraft} disabled={draftingOutreach}>
                  {draftingOutreach ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                  Draft Outreach Email
                </Button>
              </div>
            </CardHeader>
            {(aiAnalysis || outreachDraft) && (
              <CardContent className="space-y-4 border-t border-border/70 pt-4 text-sm">
                {aiAnalysis && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={aiAnalysis.verdict === 'APPLY' ? 'success' : aiAnalysis.verdict === 'CONSIDER' ? 'warning' : 'danger'}>
                        Verdict: {aiAnalysis.verdict} · {aiAnalysis.fitScore}%
                      </Badge>
                      <Badge variant="outline">{aiAnalysis.mode}</Badge>
                    </div>
                    <p className="text-muted-foreground">{aiAnalysis.summary}</p>
                    {aiAnalysis.tailoredResumeBullets?.length > 0 && (
                      <div className="glass-pill rounded-2xl p-3.5 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-semibold text-foreground">Tailored Resume Bullets (Copy to Resume)</p>
                          <button
                            type="button"
                            className="text-[11px] font-medium text-primary hover:underline"
                            onClick={() => {
                              navigator.clipboard.writeText(aiAnalysis.tailoredResumeBullets.map((b: string) => `• ${b}`).join('\n'));
                              toast.success('Copied tailored bullets!');
                            }}
                          >
                            Copy All
                          </button>
                        </div>
                        <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1">
                          {aiAnalysis.tailoredResumeBullets.map((b: string, idx: number) => (
                            <li key={idx}>{b}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {aiAnalysis.interviewFocus?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        <span className="text-xs font-medium text-muted-foreground mr-1">Interview Focus:</span>
                        {aiAnalysis.interviewFocus.map((topic: string, idx: number) => (
                          <Badge key={idx} variant="secondary">{topic}</Badge>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {outreachDraft && (
                  <div className="glass-pill rounded-2xl p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-foreground">Subject: {outreachDraft.subject}</p>
                      <button
                        type="button"
                        className="font-medium text-primary hover:underline"
                        onClick={() => {
                          navigator.clipboard.writeText(`Subject: ${outreachDraft.subject}\n\n${outreachDraft.body}`);
                          toast.success('Outreach email copied!');
                        }}
                      >
                        Copy Email
                      </button>
                    </div>
                    <p className="whitespace-pre-line text-muted-foreground">{outreachDraft.body}</p>
                  </div>
                )}
              </CardContent>
            )}
          </Card>
        </div>

        {/* Why this job matches me */}
        <div className="space-y-5">
          {match && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-violet-600" /> Why This Job Matches Me
                </CardTitle>
                <CardDescription>{match.explanation}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Eligibility banner */}
                <div
                  className={`rounded-lg border p-3 text-xs ${
                    match.eligible
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                      : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300'
                  }`}
                >
                  <p className="font-semibold inline-flex items-center gap-1.5">
                    {match.eligible ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                    {match.eligible ? 'Mandatory Eligibility: Passed' : 'Mandatory Eligibility: Failed'}
                  </p>
                  <ul className="mt-1.5 space-y-1 pl-5 list-disc">
                    {(match.eligible ? match.eligibilityReasons : match.eligibilityFailures).map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>

                {/* 6-weight breakdown */}
                <div className="space-y-2.5">
                  {breakdownRows.map((row) => (
                    <div key={row.label}>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="text-muted-foreground">{row.label}</span>
                        <span className="font-semibold">
                          {row.val}/{row.max}
                        </span>
                      </div>
                      <Progress value={(row.val / row.max) * 100} />
                    </div>
                  ))}
                </div>

                {/* Matching vs Missing */}
                {match.missingSkills.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
                      Missing Skills
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {match.missingSkills.map((s) => (
                        <Badge key={s} variant="warning">{s}</Badge>
                      ))}
                    </div>
                  </div>
                )}

                {match.suggestedImprovements.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-xs font-semibold">Suggested Improvements</p>
                    <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                      {match.suggestedImprovements.map((imp, i) => (
                        <li key={i}>{imp}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
