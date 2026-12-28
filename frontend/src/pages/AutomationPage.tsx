import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ShieldCheck,
  Save,
  Loader2,
  Zap,
  CheckCircle2,
  ExternalLink,
  Mail,
  Database,
  Sparkles,
  Target,
  ChevronDown,
  Pause,
  Play,
  AlertTriangle,
  Clock,
} from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, Select } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { AutoApplyIcon } from '@/components/NavIcons';
import { CompanyLogo } from '@/components/CompanyLogo';
import { inferDomainForName } from '@/lib/logos';

const ROLE_OPTIONS = [
  'Software Engineer',
  'SDE 1',
  'Full Stack Developer',
  'Frontend Developer',
  'Backend Developer',
  'Python Developer',
  'Java Developer',
  'React Developer',
  'Data Analyst',
  'QA Engineer',
  'DevOps Intern',
  'AI/ML Intern',
];

const CITY_OPTIONS = ['Chennai', 'Bangalore', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi NCR', 'Coimbatore', 'Kochi', 'Remote'];

export default function AutomationPage() {
  const [rule, setRule] = useState<any>(null);
  const [status, setStatus] = useState<any>(null);
  const [integrations, setIntegrations] = useState<any>(null);
  const [targetRoles, setTargetRoles] = useState<string[]>([]);
  const [preferredCities, setPreferredCities] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [runningCycle, setRunningCycle] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);
  const [testingGemini, setTestingGemini] = useState(false);
  const [savingIntg, setSavingIntg] = useState(false);
  const [togglingPause, setTogglingPause] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(true);
  const [showRejected, setShowRejected] = useState(false);
  const [showSetupDetails, setShowSetupDetails] = useState(false);
  const [lastRun, setLastRun] = useState<any>(null);
  const [browserSession, setBrowserSession] = useState<any>(null);
  const [launchingBrowser, setLaunchingBrowser] = useState(false);
  const [browserAutoSubmit, setBrowserAutoSubmit] = useState(true);
  const [profileSummary, setProfileSummary] = useState<any>(null);
  const [smtpForm, setSmtpForm] = useState({
    smtpHost: 'smtp.gmail.com',
    smtpPort: 465,
    smtpUser: '',
    smtpPass: '',
    geminiApiKey: '',
    geminiModel: 'gemini-3.5-flash-lite',
  });

  const loadData = async () => {
    const [r, s, intg, prefRes] = await Promise.all([
      api.get<{ rule: any }>('/automation-rules'),
      api.get('/autopilot/status'),
      api.get('/integrations/status'),
      api.get<{ preferences: any }>('/preferences'),
    ]);
    setRule({
      ...r.rule,
      discoveryIntervalMinutes: r.rule?.discoveryIntervalMinutes || s?.discoveryIntervalMinutes || 120,
    });
    setStatus(s);
    setIntegrations(intg);
    if (intg?.gmailSmtp?.configured && intg?.googleGemini?.configured) {
      setShowAdvanced(false);
    }
    setSmtpForm((prev) => ({
      ...prev,
      smtpHost: intg?.gmailSmtp?.host || 'smtp.gmail.com',
      smtpPort: intg?.gmailSmtp?.port || 465,
      smtpUser: intg?.gmailSmtp?.user || '',
      geminiModel: intg?.googleGemini?.model || 'gemini-3.5-flash-lite',
    }));
    setTargetRoles(prefRes.preferences?.targetRoles || []);
    setPreferredCities(prefRes.preferences?.preferredCities || []);
  };

  useEffect(() => {
    loadData().catch(() => { });
    api.get<{ profile: any }>('/profile').then((r) => setProfileSummary(r.profile)).catch(() => { });
    api.get<{ session: any }>('/applications/browser-apply/status')
      .then((r) => setBrowserSession(r.session))
      .catch(() => { });
  }, []);

  useEffect(() => {
    if (!browserSession?.running) return;
    const t = setInterval(async () => {
      try {
        const r = await api.get<{ session: any }>('/applications/browser-apply/status');
        setBrowserSession(r.session);
        if (!r.session?.running) {
          loadData().catch(() => { });
        }
      } catch {
        // ignore transient poll error
      }
    }, 2000);
    return () => clearInterval(t);
  }, [browserSession?.running]);

  const handleLaunchBrowserApply = async () => {
    setLaunchingBrowser(true);
    try {
      const s = await api.post<any>('/applications/browser-apply', {
        autoSubmit: browserAutoSubmit,
        maxJobs: 10,
      });
      setBrowserSession(s);
      toast.success('Opened Chrome! JobPilot is filling forms with Live Gemini + your PDF resume.');
    } catch (err: any) {
      toast.error(err.message || 'Could not launch Chrome Auto-Apply.');
    } finally {
      setLaunchingBrowser(false);
    }
  };

  const handleStopBrowserApply = async () => {
    try {
      await api.post('/applications/browser-apply/stop', {});
      toast.info('Stopping after current job finishes.');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleSkipBrowserJob = async () => {
    try {
      await api.post('/applications/browser-apply/skip', {});
      toast.info('Skipping to next job in queue.');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  if (!rule) return <p className="text-sm text-muted-foreground">Loading Auto-Apply console...</p>;

  const toggleItem = (list: string[], item: string, setter: (v: string[]) => void) => {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  };

  const handlePauseResume = async () => {
    setTogglingPause(true);
    try {
      const endpoint = rule.enabled ? '/automation-rules/pause' : '/automation-rules/resume';
      const res = await api.post<{ rule: any; message: string }>(endpoint, {});
      setRule(res.rule);
      await loadData();
      toast.success(res.message);
    } catch (err: any) {
      toast.error(err.message || 'Could not update automation state.');
    } finally {
      setTogglingPause(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await Promise.all([
        api.put('/automation-rules', {
          enabled: rule.enabled,
          discoveryIntervalMinutes: Number(rule.discoveryIntervalMinutes || 120),
          minMatchScore: Number(rule.minMatchScore),
          dailyApplicationLimit: Math.min(20, Math.max(1, Number(rule.dailyApplicationLimit))),
          requireEligible: rule.requireEligible,
          strictLocationCheck: Boolean(rule.strictLocationCheck),
          pauseOnUnknownQuestions: rule.pauseOnUnknownQuestions !== false,
          autoAttachResume: rule.autoAttachResume !== false,
          allowedSourceTypes: rule.allowedSourceTypes,
        }),
        api.put('/preferences', {
          targetRoles,
          preferredCities,
        }),
      ]);
      await loadData();
      toast.success('Target jobs & Smart Auto-Apply rules saved!');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleRunAutoPilot = async () => {
    setRunning(true);
    try {
      const res = await api.post('/autopilot/run');
      setLastRun(res);
      await loadData();
      toast.success(res.summary);
    } catch (err: any) {
      toast.error(err.message || 'Auto-Apply run failed');
    } finally {
      setRunning(false);
    }
  };

  const handleTestGemini = async () => {
    setTestingGemini(true);
    try {
      const res = await api.post<{ message: string }>('/integrations/test-gemini', {});
      toast.success(res.message);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setTestingGemini(false);
    }
  };

  const handleTestEmail = async () => {
    setTestingEmail(true);
    try {
      const res = await api.post<{ message: string }>('/integrations/test-email', {});
      toast.success(res.message);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setTestingEmail(false);
    }
  };

  const handleSaveIntegrations = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingIntg(true);
    try {
      const res = await api.put<{ message: string }>('/integrations/config', {
        smtpHost: smtpForm.smtpHost,
        smtpPort: Number(smtpForm.smtpPort),
        smtpUser: smtpForm.smtpUser,
        smtpPass: smtpForm.smtpPass || undefined,
        geminiApiKey: smtpForm.geminiApiKey || undefined,
        geminiModel: smtpForm.geminiModel,
      });
      setSmtpForm((prev) => ({ ...prev, smtpPass: '', geminiApiKey: '' }));
      await loadData();
      toast.success(res.message);
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSavingIntg(false);
    }
  };

  const handleDisconnectIntegrations = async () => {
    if (!window.confirm('Remove your saved Gmail App Password and Gemini API key from your account?')) return;
    try {
      await api.del('/integrations/config');
      setSmtpForm((prev) => ({ ...prev, smtpUser: '', smtpPass: '', geminiApiKey: '' }));
      await loadData();
      toast.success('Personal email & AI keys removed.');
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const handleRunFullCycle = async () => {
    setRunningCycle(true);
    try {
      const res = await api.post('/autopilot/run-cycle');
      setLastRun(res);
      await loadData();
      toast.success(res.summary);
    } catch (err: any) {
      toast.error(err.message || 'Full search + auto-apply cycle failed');
    } finally {
      setRunningCycle(false);
    }
  };

  const intervalMinutes = status?.discoveryIntervalMinutes ?? rule.discoveryIntervalMinutes ?? 120;
  const intervalLabel =
    intervalMinutes >= 60
      ? `Every ${intervalMinutes / 60} hour${intervalMinutes === 60 ? '' : 's'}`
      : `Every ${intervalMinutes} minutes`;

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-3.5">
          <AutoApplyIcon className="mt-0.5 h-11 w-11" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight">Smart Auto-Apply</h1>
              <Badge variant={rule.enabled ? 'success' : 'warning'}>
                {rule.enabled ? `Enabled · ${intervalLabel}` : 'Paused'}
              </Badge>
              <Badge variant={status?.geminiConfigured ? 'success' : 'secondary'}>
                {status?.geminiConfigured ? 'Gemini Live' : 'Gemini Key Needed'}
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground mt-0.5">
              {intervalLabel} · ≥{status?.minMatchScore ?? rule.minMatchScore ?? 80}% match · Max {status?.dailyApplicationLimit ?? rule.dailyApplicationLimit ?? 20}/day (IST)
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="default"
            variant={rule.enabled ? 'outline' : 'default'}
            onClick={handlePauseResume}
            disabled={togglingPause}
          >
            {togglingPause ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : rule.enabled ? (
              <Pause className="h-4 w-4" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            {rule.enabled ? 'Pause' : 'Resume'}
          </Button>
          <Button size="default" variant="outline" onClick={handleRunAutoPilot} disabled={running || runningCycle}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />}
            {running ? 'Running...' : 'Match & Apply'}
          </Button>
          <Button size="default" onClick={handleRunFullCycle} disabled={runningCycle || running}>
            {runningCycle ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
            {runningCycle ? 'Searching & Applying...' : 'Search Jobs + Auto-Apply'}
          </Button>
        </div>
      </div>

      {/* Built-in Chrome Browser Auto-Apply */}
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Zap className="h-4 w-4 text-primary" />
                Chrome Auto-Apply
              </CardTitle>
              <CardDescription className="mt-1 text-xs">
                Auto-fills forms, attaches resume, and pauses on OTP or CAPTCHA.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="glass-pill flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={browserAutoSubmit}
                  onChange={(e) => setBrowserAutoSubmit(e.target.checked)}
                />
                Auto-submit
              </label>
              {browserSession?.running ? (
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="outline" onClick={handleSkipBrowserJob}>
                    Skip → Next
                  </Button>
                  <Button size="sm" variant="destructive" onClick={handleStopBrowserApply}>
                    <Pause className="h-4 w-4" /> Stop Run
                  </Button>
                </div>
              ) : (
                <Button size="sm" onClick={handleLaunchBrowserApply} disabled={launchingBrowser}>
                  {launchingBrowser ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                  {launchingBrowser ? 'Launching Chrome...' : 'Launch Chrome Auto-Apply'}
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        {profileSummary &&
          (!profileSummary.eeoPreferences?.gender ||
            !profileSummary.eeoPreferences?.hispanicLatino ||
            !profileSummary.eeoPreferences?.veteranStatus ||
            !profileSummary.workDeclarations?.hasEmploymentRestrictions ||
            !profileSummary.workDeclarations?.governmentProcurementHistory ||
            !profileSummary.homeAddress) && (
            <CardContent className="border-t border-border/70 py-3">
              <div className="glass-pill flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5 text-muted-foreground">
                  <span className="font-medium text-foreground">Missing profile:</span>
                  {[
                    !profileSummary.homeAddress && 'Address',
                    !profileSummary.workDeclarations?.governmentProcurementHistory && 'Gov. Procurement',
                    !profileSummary.workDeclarations?.hasEmploymentRestrictions && 'Employment Agreements',
                    (!profileSummary.eeoPreferences?.gender || !profileSummary.eeoPreferences?.hispanicLatino || !profileSummary.eeoPreferences?.veteranStatus) && 'EEO',
                  ]
                    .filter(Boolean)
                    .map((item) => (
                      <Badge key={String(item)} variant="secondary" className="text-[10px]">
                        {item}
                      </Badge>
                    ))}
                </div>
                <Button size="sm" variant="outline" asChild>
                  <Link to="/profile">Complete Profile →</Link>
                </Button>
              </div>
            </CardContent>
          )}
        {browserSession && (
          <CardContent className="space-y-3 border-t border-border/70 pt-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-semibold text-foreground">{browserSession.currentStep}</p>
              <Badge variant={browserSession.running ? 'success' : 'secondary'}>
                {browserSession.running ? `Running ${browserSession.currentIndex}/${browserSession.totalJobs}` : 'Finished'}
              </Badge>
            </div>
            {browserSession.items?.length > 0 && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="glass-pill rounded-xl px-3 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Applied</p>
                  <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300">
                    {browserSession.items.filter((i: any) => i.status === 'applied').length}
                  </p>
                </div>
                <div className="glass-pill rounded-xl px-3 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Fields Filled</p>
                  <p className="text-sm font-bold text-foreground">
                    {browserSession.items.reduce((acc: number, i: any) => acc + (Number(i.filledCount) || 0), 0)}
                  </p>
                </div>
                <div className="glass-pill rounded-xl px-3 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Waiting Human</p>
                  <p className="text-sm font-bold text-amber-700 dark:text-amber-300">
                    {browserSession.items.filter((i: any) => i.status.startsWith('paused_') || i.status === 'waiting_human').length}
                  </p>
                </div>
                <div className="glass-pill rounded-xl px-3 py-2">
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Closed / Skipped</p>
                  <p className="text-sm font-bold text-muted-foreground">
                    {browserSession.items.filter((i: any) => i.status === 'closed_listing' || i.status === 'skipped').length}
                  </p>
                </div>
              </div>
            )}
            {browserSession.items?.length > 0 && (
              <div className="grid gap-2">
                {browserSession.items.map((it: any) => (
                  <div key={it.applicationId} className="glass-pill flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">{it.company} — {it.title}</p>
                      <p className="text-[11px] text-muted-foreground">{it.message}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {it.status === 'paused_otp' && (
                        <Button size="sm" variant="outline" asChild>
                          <a href="https://mail.google.com" target="_blank" rel="noreferrer">
                            Open Gmail <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                      )}
                      {it.applyUrl && it.status.startsWith('paused_') && (
                        <Button size="sm" variant="ghost" title="Open employer application URL" asChild>
                          <a href={it.applyUrl} target="_blank" rel="noreferrer">
                            Portal <ExternalLink className="h-3 w-3" />
                          </a>
                        </Button>
                      )}
                      <Badge
                        variant={
                          it.status === 'applied'
                            ? 'success'
                            : it.status === 'failed'
                              ? 'danger'
                              : it.status.startsWith('paused_') || it.status === 'ready_open'
                                ? 'warning'
                                : 'secondary'
                        }
                      >
                        {it.status === 'applied'
                          ? `Applied (${it.confirmationId})`
                          : it.status === 'paused_captcha'
                            ? 'CAPTCHA Open'
                            : it.status === 'paused_otp'
                              ? 'OTP Open'
                              : it.status === 'paused_legal'
                                ? 'Legal Checkbox'
                                : it.status === 'paused_login'
                                  ? 'Login Open'
                                  : it.status === 'paused_review'
                                    ? 'Needs Input'
                                    : it.status === 'ready_open'
                                      ? 'Ready in Chrome'
                                      : it.status === 'closed_listing'
                                        ? 'Closed / Expired'
                                        : it.status}
                      </Badge>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {browserSession.logs?.length > 0 && (
              <div className="glass-pill max-h-32 overflow-y-auto rounded-2xl p-3 font-mono text-[11px] text-slate-800 space-y-0.5">
                {browserSession.logs.slice(-10).map((line: string, idx: number) => (
                  <p key={idx}>{line}</p>
                ))}
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* Collapsible Setup Checklist */}
      {status?.blockingReasons?.length > 0 && (
        <div className="glass-panel rounded-[22px] px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowSetupDetails((v) => !v)}
              className="inline-flex items-center gap-2 font-medium text-amber-700 dark:text-amber-300"
            >
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Setup Checklist ({status.blockingReasons.length} items)</span>
              <span className="glass-pill inline-flex h-6 w-6 items-center justify-center rounded-full">
                <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${showSetupDetails ? 'rotate-180 text-primary' : ''}`} />
              </span>
            </button>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" asChild>
                <Link to="/extension">Extension Setup</Link>
              </Button>
              <Button size="sm" variant="outline" asChild>
                <Link to="/applications">Prepared Queue</Link>
              </Button>
            </div>
          </div>
          {showSetupDetails && (
            <ul className="mt-2.5 list-disc space-y-1 border-t border-border/60 pl-5 pt-2.5 text-muted-foreground">
              {status.blockingReasons.map((reason: string, idx: number) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Smart Auto-Apply Quota & Pipeline Metrics */}
      {status && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="glass-card-3d rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Daily Quota ({status.timezone || 'Asia/Kolkata'})</span>
              <CheckCircle2 className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-1.5 text-xl font-bold text-foreground">
              {status.successfulToday ?? 0} / {status.dailyApplicationLimit ?? 20}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              <strong>{status.remainingToday ?? 20}</strong> remaining today ({status.dateIst || 'IST'})
            </p>
          </div>

          <div className="glass-card-3d rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Jobs Pipeline</span>
              <Target className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-1.5 text-xl font-bold text-foreground">
              {status.jobsDiscovered ?? 0}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              <strong className="text-emerald-700">{status.eligibleJobsCount ?? 0}</strong> eligible ·{' '}
              <strong className="text-amber-700">{status.rejectedJobsCount ?? 0}</strong> filtered
            </p>
          </div>

          <div className="glass-card-3d rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Review Queue</span>
              <AlertTriangle className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-1.5 text-xl font-bold text-foreground">
              {status.totalConfirmedApplied ?? 0} <span className="text-xs font-normal text-muted-foreground">applied</span>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              OTP <strong>{status.awaitingOtpCount ?? 0}</strong> · Review <strong>{status.awaitingManualReviewCount ?? status.totalAutoPrepared ?? 0}</strong> · Failed <strong>{status.totalFailedSubmissions ?? 0}</strong>
            </p>
          </div>

          <div className="glass-card-3d rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Auto-Sync</span>
              <Clock className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-1.5 text-sm font-semibold text-foreground">
              {intervalLabel}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Next: {status.nextScheduledRunAt ? new Date(status.nextScheduledRunAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' }) + ' IST' : 'Scheduled'}
            </p>
          </div>
        </div>
      )}

      {/* Live Infrastructure / API Status */}
      {integrations && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="glass-card-3d rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Database</span>
              <Database className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-1.5 text-sm font-semibold text-foreground">
              {integrations.mongodb.configured ? 'MongoDB Atlas' : 'Local Dev Store'}
            </p>
            <Badge variant={integrations.mongodb.configured ? 'success' : 'warning'} className="mt-2">
              {integrations.mongodb.activeMode}
            </Badge>
          </div>

          <div className="glass-card-3d rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Google Gemini</span>
              <Sparkles className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-1.5 text-sm font-semibold text-foreground">
              {integrations.googleGemini.configured ? integrations.googleGemini.model : 'Not Connected'}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <Badge variant={integrations.googleGemini.configured ? 'success' : 'secondary'}>
                {integrations.googleGemini.configured ? 'Live Auto-Write' : 'Template Fallback'}
              </Badge>
              <button
                type="button"
                onClick={handleTestGemini}
                disabled={testingGemini}
                className="text-[11px] font-medium text-primary hover:underline"
              >
                {testingGemini ? 'Testing...' : 'Test Live'}
              </button>
            </div>
          </div>

          <div className="glass-card-3d rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Gmail / SMTP</span>
              <Mail className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-1.5 text-sm font-semibold text-foreground truncate">
              {integrations.gmailSmtp.configured ? integrations.gmailSmtp.host : 'Not Connected'}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <Badge variant={integrations.gmailSmtp.configured ? 'success' : 'secondary'}>
                {integrations.gmailSmtp.configured ? 'Ready' : 'Setup Needed'}
              </Badge>
              <button
                type="button"
                onClick={handleTestEmail}
                disabled={testingEmail}
                className="text-[11px] font-medium text-primary hover:underline"
              >
                {testingEmail ? 'Testing...' : 'Test'}
              </button>
            </div>
          </div>

          <div className="glass-card-3d rounded-2xl p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>Target-Role Matches</span>
              <Target className="h-4 w-4 text-primary" />
            </div>
            <p className="mt-1 text-xl font-bold">
              {status?.targetRoleMatchedCount ?? 0} live
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
              <Badge variant={rule.enabled ? 'success' : 'secondary'}>
                Auto-Scheduler: {rule.enabled ? `ON (${intervalLabel})` : 'Paused'}
              </Badge>
              <span className="text-muted-foreground">
                {status?.directEmailReadyCount ?? 0} email-direct · {status?.processedToday ?? 0}/{status?.dailyApplicationLimit ?? 5} today
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Target Jobs Picker */}
      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="flex items-center gap-2">
            <Target className="h-5 w-5 text-primary" /> Target Roles & Locations
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <Label className="mb-2.5 block">Target Roles</Label>
            <div className="flex flex-wrap gap-2">
              {ROLE_OPTIONS.map((role) => {
                const active = targetRoles.includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => toggleItem(targetRoles, role, setTargetRoles)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all ${active
                      ? 'border-blue-500/45 bg-blue-500/15 text-blue-900 shadow-sm'
                      : 'glass-pill text-muted-foreground hover:border-blue-400/50 hover:text-foreground'
                      }`}
                  >
                    {active ? '✓ ' : ''}{role}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <Label className="mb-2.5 block">Preferred Indian Cities</Label>
            <div className="flex flex-wrap gap-2">
              {CITY_OPTIONS.map((city) => {
                const active = preferredCities.includes(city);
                return (
                  <button
                    key={city}
                    type="button"
                    onClick={() => toggleItem(preferredCities, city, setPreferredCities)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-all ${active
                      ? 'border-blue-500/45 bg-blue-500/15 text-blue-900 shadow-sm'
                      : 'glass-pill text-muted-foreground hover:border-blue-400/50 hover:text-foreground'
                      }`}
                  >
                    {active ? '✓ ' : ''}{city}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Search &amp; Auto-Apply Interval</Label>
              <Select
                icon={<Clock className="h-4 w-4" />}
                value={String(rule.discoveryIntervalMinutes || 120)}
                onChange={(e) => setRule({ ...rule, discoveryIntervalMinutes: Number(e.target.value) })}
              >
                <option value="30">Every 30 minutes</option>
                <option value="60">Every 1 hour</option>
                <option value="120">Every 2 hours (Recommended)</option>
                <option value="240">Every 4 hours</option>
                <option value="360">Every 6 hours</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Minimum Match Score (%)</Label>
              <Input
                type="number"
                min={30}
                max={100}
                value={rule.minMatchScore}
                onChange={(e) => setRule({ ...rule, minMatchScore: Number(e.target.value) })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Daily Successful Limit (max 20 · IST)</Label>
              <Input
                type="number"
                min={1}
                max={20}
                value={rule.dailyApplicationLimit}
                onChange={(e) => setRule({ ...rule, dailyApplicationLimit: Math.min(20, Number(e.target.value)) })}
              />
            </div>
          </div>

          <div className="space-y-2.5 text-sm">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={rule.enabled}
                onChange={(e) => setRule({ ...rule, enabled: e.target.checked })}
                className="accent-primary"
              />
              Enable scheduled Smart Auto-Apply
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                className="accent-primary"
                checked={rule.requireEligible}
                onChange={(e) => setRule({ ...rule, requireEligible: e.target.checked })}
              />
              Enforce batch, degree &amp; experience eligibility
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                className="accent-primary"
                checked={rule.autoAttachResume !== false}
                onChange={(e) => setRule({ ...rule, autoAttachResume: e.target.checked })}
              />
              Auto-attach best matching approved resume
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                className="accent-primary"
                checked={rule.pauseOnUnknownQuestions !== false}
                onChange={(e) => setRule({ ...rule, pauseOnUnknownQuestions: e.target.checked })}
              />
              Pause on unknown, OTP, CAPTCHA or legal questions
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={handleSave} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Target Jobs & Rules
            </Button>
            <Button variant="outline" asChild>
              <Link to="/applications">View Prepared Queue ({status?.totalAutoPrepared ?? 0})</Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Collapsible Rejected Jobs & Reasons Panel */}
      {status?.recentRejected?.length > 0 && (
        <Card>
          <CardHeader className="pb-4">
            <button
              type="button"
              onClick={() => setShowRejected((v) => !v)}
              className="flex w-full items-center justify-between gap-3 text-left"
            >
              <div>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <AlertTriangle className="h-4 w-4 text-amber-400" />
                  Rejected Jobs &amp; Rejection Reasons ({status.rejectedJobsCount ?? status.recentRejected.length})
                </CardTitle>
                <CardDescription className="mt-1 text-xs">
                  Filtered out by match score threshold or mandatory eligibility checks.
                </CardDescription>
              </div>
              <span className="glass-pill inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground">
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-200 ${showRejected ? 'rotate-180 text-primary' : ''}`}
                />
              </span>
            </button>
          </CardHeader>
          {showRejected && (
            <CardContent className="space-y-2 border-t border-border/70 pt-4 text-xs">
              {status.recentRejected.map((rj: any) => (
                <div key={rj.jobId} className="glass-pill rounded-2xl p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold text-foreground">{rj.title} · <span className="text-muted-foreground font-normal">{rj.company}</span></p>
                    <Badge variant={rj.eligible ? 'secondary' : 'danger'}>
                      {rj.matchScore}% · {rj.eligible ? 'Below Threshold' : 'Eligibility Failed'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-muted-foreground">{(rj.reasons || []).join(' ')}</p>
                </div>
              ))}
            </CardContent>
          )}
        </Card>
      )}

      {/* Collapsible Optional Setup — keeps main experience simple */}
      <Card>
        <CardHeader className="pb-4">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between gap-3 text-left"
          >
            <div>
              <CardTitle className="flex items-center gap-2 text-sm">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Optional: Connect Gmail &amp; Google Gemini (Advanced)
                {(integrations?.gmailSmtp?.configured || integrations?.googleGemini?.configured) && (
                  <Badge variant="success">Active</Badge>
                )}
              </CardTitle>
              <CardDescription className="mt-1 text-xs">
                Optional setup for email-direct jobs and custom Gemini keys.
              </CardDescription>
            </div>
            <span className="glass-pill inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted-foreground">
              <ChevronDown
                className={`h-4 w-4 transition-transform duration-200 ${showAdvanced ? 'rotate-180 text-primary' : ''}`}
              />
            </span>
          </button>
        </CardHeader>
        {showAdvanced && (
          <CardContent className="border-t border-border/70 pt-5">
            {(integrations?.gmailSmtp?.source === 'user' || integrations?.googleGemini?.source === 'user') && (
              <div className="mb-4 flex justify-end">
                <Button variant="ghost" size="sm" className="text-destructive" onClick={handleDisconnectIntegrations}>
                  Disconnect Keys
                </Button>
              </div>
            )}
            <form onSubmit={handleSaveIntegrations} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="smtpUser">Your Gmail Address</Label>
                    <Badge variant={integrations?.gmailSmtp?.configured ? 'success' : 'secondary'}>
                      {integrations?.gmailSmtp?.configured ? 'Connected' : 'Not set'}
                    </Badge>
                  </div>
                  <Input
                    id="smtpUser"
                    type="email"
                    placeholder="yourname@gmail.com"
                    value={smtpForm.smtpUser}
                    onChange={(e) => setSmtpForm({ ...smtpForm, smtpUser: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="smtpPass">16-Char Google App Password</Label>
                    <a
                      href="https://myaccount.google.com/apppasswords"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-medium text-primary hover:underline"
                    >
                      Get App Password →
                    </a>
                  </div>
                  <Input
                    id="smtpPass"
                    type="password"
                    placeholder={integrations?.gmailSmtp?.configured ? 'Saved (enter to replace)' : 'abcd efgh ijkl mnop'}
                    value={smtpForm.smtpPass}
                    onChange={(e) => setSmtpForm({ ...smtpForm, smtpPass: e.target.value })}
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="geminiApiKey">Google Gemini API Key (optional — smart cover letters & answers)</Label>
                    <a
                      href="https://aistudio.google.com/app/apikey"
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-medium text-primary hover:underline"
                    >
                      Get Gemini Key →
                    </a>
                  </div>
                  <Input
                    id="geminiApiKey"
                    type="password"
                    placeholder={integrations?.googleGemini?.configured ? 'Saved (enter to replace)' : 'AIzaSy...'}
                    value={smtpForm.geminiApiKey}
                    onChange={(e) => setSmtpForm({ ...smtpForm, geminiApiKey: e.target.value })}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Button type="submit" disabled={savingIntg}>
                  {savingIntg ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save & Connect
                </Button>
                <Button type="button" variant="outline" onClick={handleTestEmail} disabled={testingEmail}>
                  {testingEmail ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                  Send Test Email
                </Button>
                <Button type="button" variant="outline" onClick={handleTestGemini} disabled={testingGemini}>
                  {testingGemini ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  Test Gemini Live
                </Button>
                <span className="text-[11px] text-muted-foreground">
                  Encrypted at rest · Never shared · Uses your normal Gmail only via App Password (2-Step Verification required).
                </span>
              </div>
            </form>
          </CardContent>
        )}
      </Card>

      {/* Live Run Output */}
      {lastRun && (
        <Card className="border-emerald-400/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-primary" /> Last Auto-Apply Run
            </CardTitle>
            <CardDescription>{lastRun.summary}</CardDescription>
          </CardHeader>
          {lastRun.items?.length > 0 && (
            <CardContent className="space-y-2.5">
              {lastRun.items.map((item: any) => (
                <div
                  key={item.jobId}
                  className="glass-pill flex flex-col justify-between gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-3">
                    <CompanyLogo
                      company={item.company}
                      companyLogo={item.companyLogo}
                      companyDomain={inferDomainForName(item.company, item.companyDomain)}
                      size="sm"
                    />
                    <div>
                      <p className="text-sm font-semibold text-foreground">{item.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.company} · <strong>{item.matchScore}% Match</strong>
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={item.outcome === 'auto_submitted' ? 'success' : 'warning'}>
                      {item.outcome === 'auto_submitted' ? `Sent: ${item.confirmationId}` : 'Written & Queued'}
                    </Badge>
                    <Button size="sm" variant="outline" asChild>
                      <a href={item.applyUrl} target="_blank" rel="noreferrer">
                        Open Form <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  </div>
                </div>
              ))}
            </CardContent>
          )}
        </Card>
      )}
    </div>
  );
}
