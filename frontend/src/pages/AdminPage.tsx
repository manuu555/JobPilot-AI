import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  RefreshCw,
  Plus,
  Activity,
  Database,
  Server,
  HardDrive,
  Mail,
} from 'lucide-react';
import { api } from '@/lib/api';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input, Label, Select } from '@/components/ui/input';
import { CompanyLogo } from '@/components/CompanyLogo';
import { AdminIcon } from '@/components/NavIcons';
import { inferDomainForName } from '@/lib/logos';
import { formatLabel, formatRelativeDate } from '@/lib/utils';

export default function AdminPage() {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [type, setType] = useState('greenhouse');
  const [boardIdentifier, setBoardIdentifier] = useState('');
  const [endpointUrl, setEndpointUrl] = useState('');
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [runningCycle, setRunningCycle] = useState(false);

  const { data: dash } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => api.get('/admin/dashboard'),
  });
  const { data: sourcesData } = useQuery({
    queryKey: ['admin-sources'],
    queryFn: () => api.get<{ sources: any[] }>('/admin/sources'),
  });
  const { data: logsData } = useQuery({
    queryKey: ['admin-ingestion-logs'],
    queryFn: () => api.get<{ logs: any[] }>('/admin/ingestion-logs'),
  });
  const { data: usersData } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => api.get<{ users: any[] }>('/admin/users'),
  });

  const addSource = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/sources', {
        name,
        type,
        boardIdentifier,
        endpointUrl: endpointUrl || undefined,
      });
      toast.success('Job source added! Click Sync Now to ingest.');
      setName('');
      setBoardIdentifier('');
      setEndpointUrl('');
      qc.invalidateQueries({ queryKey: ['admin-sources'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const syncSource = async (id: string) => {
    setSyncingId(id);
    try {
      const res = await api.post(`/admin/sources/${id}/sync`);
      toast.success(
        res.queued
          ? 'Ingestion job queued via BullMQ.'
          : `Sync finished: ${res.log?.insertedCount ?? 0} added, ${res.log?.updatedCount ?? 0} updated, ${res.log?.duplicateCount ?? 0} duplicates skipped.`
      );
      qc.invalidateQueries({ queryKey: ['admin-sources'] });
      qc.invalidateQueries({ queryKey: ['admin-ingestion-logs'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSyncingId(null);
    }
  };

  const toggleSource = async (s: any) => {
    await api.patch(`/admin/sources/${s._id}`, { enabled: !s.enabled });
    qc.invalidateQueries({ queryKey: ['admin-sources'] });
  };

  const purgeDemoJobs = async () => {
    if (!window.confirm('Remove all non-live sample/demo job listings so only real live jobs remain?')) return;
    try {
      const res = await api.del<{ deletedJobs: number; deletedSources: number }>('/admin/demo-jobs');
      toast.success(`Removed ${res.deletedJobs} sample jobs and ${res.deletedSources} mock source(s).`);
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      qc.invalidateQueries({ queryKey: ['admin-sources'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const triggerCycleNow = async () => {
    setRunningCycle(true);
    try {
      const res = await api.post<{ run: any }>('/admin/scheduler-run');
      toast.success(
        `Cycle ${res.run.status}: ${res.run.jobsInserted} inserted · ${res.run.autoApplied} auto-applied · ${res.run.autoFailed} failed.`
      );
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      qc.invalidateQueries({ queryKey: ['admin-ingestion-logs'] });
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setRunningCycle(false);
    }
  };

  const m = dash?.metrics;
  const h = dash?.systemHealth;
  const sched = dash?.scheduler;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3.5">
          <AdminIcon className="h-11 w-11" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Admin Console</h1>
            <p className="text-sm text-muted-foreground">
              Monitor system health, configure authorized public job board connectors, and inspect ingestion logs.
            </p>
          </div>
        </div>
        {(m?.demoJobs ?? 0) > 0 && (
          <Button variant="destructive" size="sm" onClick={purgeDemoJobs}>
            Purge {m.demoJobs} Sample Jobs
          </Button>
        )}
      </div>

      {/* Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'Registered Candidates', val: m?.totalCandidates ?? 0 },
          { label: 'Active Jobs (Live / Sample)', val: `${m?.activeJobs ?? 0} (${m?.liveJobs ?? 0}/${m?.demoJobs ?? 0})` },
          { label: 'Connected Sources', val: `${m?.connectedSources ?? 0} / ${m?.totalSources ?? 0}` },
          { label: 'Failed Syncs / Duplicates', val: `${m?.failedSourceRequests ?? 0} / ${m?.duplicateRecords ?? 0}` },
        ].map((k) => (
          <Card key={k.label}>
            <CardContent className="p-4">
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className="mt-1 text-2xl font-bold">{k.val}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* System Health */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex items-center gap-3 rounded-2xl glass-card-3d p-3.5 text-xs">
          <Database className="h-4 w-4 text-primary" />
          <div>
            <p className="text-muted-foreground">Database Mode</p>
            <p className="font-semibold">{h?.databaseMode || '—'}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl glass-card-3d p-3.5 text-xs">
          <Activity className="h-4 w-4 text-primary" />
          <div>
            <p className="text-muted-foreground">Ingestion Queue</p>
            <p className="font-semibold">{h?.queueMode || '—'}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl glass-card-3d p-3.5 text-xs">
          <Server className="h-4 w-4 text-primary" />
          <div>
            <p className="text-muted-foreground">AI Service</p>
            <p className="font-semibold">{h?.aiService?.mode || '—'}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl glass-card-3d p-3.5 text-xs">
          <HardDrive className="h-4 w-4 text-primary" />
          <div>
            <p className="text-muted-foreground">Storage / Email</p>
            <p className="font-semibold flex items-center gap-1">
              {h?.storageMode || '—'} · <Mail className="h-3 w-3" /> {h?.emailConfigured ? 'SMTP' : 'Off'}
            </p>
          </div>
        </div>
      </div>

      {/* 30-Minute Unified Scheduler Monitoring */}
      <Card>
        <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="h-4 w-4 text-primary" />
              Discovery &amp; Smart Auto-Apply Scheduler
              <Badge variant={sched?.running ? 'warning' : 'success'}>
                {sched?.running ? 'Running (Overlap Locked)' : 'Idle · Ready'}
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs mt-1">
              Mode: <strong>{sched?.mode || h?.queueMode || '—'}</strong> · Interval:{' '}
              <strong>Every {sched?.intervalMinutes ?? 30} min</strong> · Last run:{' '}
              <strong>{sched?.lastRunAt ? formatRelativeDate(sched.lastRunAt) : 'Not yet'}</strong> · Next run:{' '}
              <strong>{sched?.nextRunAt ? new Date(sched.nextRunAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : 'Scheduled'}</strong>
            </CardDescription>
          </div>
          <Button size="sm" onClick={triggerCycleNow} disabled={runningCycle || sched?.running}>
            <RefreshCw className={`h-3.5 w-3.5 ${runningCycle ? 'animate-spin' : ''}`} />
            {runningCycle ? 'Running...' : 'Run Cycle Now'}
          </Button>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {(sched?.recentRuns || []).length === 0 ? (
            <p className="text-muted-foreground">No scheduler cycles executed in this session yet.</p>
          ) : (
            (sched?.recentRuns || []).slice(0, 6).map((r: any) => (
              <div key={r._id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
                <div>
                  <p className="font-semibold">
                    {formatLabel(r.trigger)} cycle · {r.sourcesSynced} sources · {r.durationMs} ms
                  </p>
                  <p className="text-muted-foreground">
                    +{r.jobsInserted} new · {r.jobsUpdated} upd · {r.duplicatesSkipped} dup · Auto-apply: {r.autoApplied} sent, {r.autoPrepared} review, {r.autoFailed} failed
                  </p>
                  {r.errorMessage && <p className="text-amber-500 mt-0.5">{r.errorMessage}</p>}
                </div>
                <Badge
                  variant={
                    r.status === 'success'
                      ? 'success'
                      : r.status === 'failed'
                      ? 'danger'
                      : 'warning'
                  }
                >
                  {formatLabel(r.status)}
                </Badge>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Add Source */}
      <Card>
        <CardHeader>
          <CardTitle>Connect Authorized Job Source</CardTitle>
          <CardDescription>
            Supports official public APIs: Greenhouse, Lever, Ashby, SmartRecruiters, and custom JSON feeds. Zero scraping.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={addSource} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5 items-end">
            <div className="space-y-1">
              <Label>Display Name</Label>
              <Input placeholder="e.g. Razorpay Careers" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>Connector Type</Label>
              <Select value={type} onChange={(e) => setType(e.target.value)}>
                <option value="greenhouse">Greenhouse</option>
                <option value="lever">Lever</option>
                <option value="ashby">Ashby</option>
                <option value="smartrecruiters">SmartRecruiters</option>
                <option value="remotive">Remotive (Live, No Key)</option>
                <option value="arbeitnow">Arbeitnow (Live, No Key)</option>
                <option value="custom_feed">Custom JSON Feed</option>
                <option value="demo_mock">Sample Mock (Dev)</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Board / Company Slug</Label>
              <Input placeholder="e.g. razorpay" value={boardIdentifier} onChange={(e) => setBoardIdentifier(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>Override URL (optional)</Label>
              <Input placeholder="https://..." value={endpointUrl} onChange={(e) => setEndpointUrl(e.target.value)} />
            </div>
            <Button type="submit"><Plus className="h-4 w-4" /> Add Source</Button>
          </form>
        </CardContent>
      </Card>

      {/* Sources table */}
      <Card>
        <CardHeader><CardTitle>Configured Sources</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Jobs</th>
                <th className="px-4 py-3">Last Synced</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(sourcesData?.sources || []).map((s) => (
                <tr key={s._id}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5">
                      <CompanyLogo
                        company={s.name}
                        companyDomain={inferDomainForName(s.name)}
                        size="sm"
                      />
                      <div>
                        <p className="font-semibold">{s.name}</p>
                        <p className="text-xs text-muted-foreground font-mono">{s.boardIdentifier}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {formatLabel(s.type)} {s.isDemoSource && <Badge variant="warning">Sample</Badge>}
                  </td>
                  <td className="px-4 py-3">
                    <Badge variant={s.status === 'healthy' ? 'success' : s.status === 'error' ? 'danger' : 'secondary'}>
                      {formatLabel(s.status)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-xs">{s.totalJobsSynced}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">{formatRelativeDate(s.lastSyncedAt)}</td>
                  <td className="px-4 py-3 text-right space-x-2">
                    <Button size="sm" variant="outline" onClick={() => toggleSource(s)}>
                      {s.enabled ? 'Disable' : 'Enable'}
                    </Button>
                    <Button size="sm" disabled={syncingId === s._id || !s.enabled} onClick={() => syncSource(s._id)}>
                      <RefreshCw className={`h-3.5 w-3.5 ${syncingId === s._id ? 'animate-spin' : ''}`} />
                      Sync
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Ingestion logs + Users */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Recent Ingestion Logs</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {(logsData?.logs || []).slice(0, 8).map((l) => (
              <div key={l._id} className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <p className="font-semibold">{l.sourceName}</p>
                  <p className="text-muted-foreground">
                    Fetched {l.fetchedCount} · +{l.insertedCount} new · {l.updatedCount} upd · {l.duplicateCount} dup
                  </p>
                  {l.errorMessage && <p className="text-rose-600 mt-0.5">{l.errorMessage}</p>}
                </div>
                <Badge variant={l.status === 'success' ? 'success' : l.status === 'failed' ? 'danger' : 'warning'}>
                  {l.status}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Users Directory</CardTitle>
            <CardDescription>Privacy-minimal view — private resumes & notes are never exposed here.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {(usersData?.users || []).map((u) => (
              <div key={u.id} className="flex items-center justify-between rounded-lg border border-border p-3">
                <div>
                  <p className="font-semibold">{u.name}</p>
                  <p className="text-muted-foreground">{u.email}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={u.role === 'admin' ? 'violet' : 'secondary'}>{u.role}</Badge>
                  <Badge variant={u.isActive ? 'success' : 'danger'}>{u.isActive ? 'Active' : 'Disabled'}</Badge>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
