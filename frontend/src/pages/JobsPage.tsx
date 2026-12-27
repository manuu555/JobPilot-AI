import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Search, SlidersHorizontal, AlertCircle, RotateCcw, RefreshCw, BookmarkPlus, X } from 'lucide-react';
import { api } from '@/lib/api';
import { Input, Select, Label } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { JobCard } from '@/components/JobCard';
import { JobsIcon } from '@/components/NavIcons';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import type { Job } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { readSavedSearches, writeSavedSearches, type SavedSearch, type SearchFilters } from '@/lib/savedSearches';

const CITIES = ['all', 'Chennai', 'Bangalore', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi NCR', 'Coimbatore', 'Kochi', 'Remote'];

export default function JobsPage() {
  const [params] = useSearchParams();
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id || '';
  const [savedSearches, setSavedSearches] = useState<SavedSearch[]>(() => readSavedSearches(userId));
  const [searchName, setSearchName] = useState('');
  const [showSaveSearch, setShowSaveSearch] = useState(false);

  const [q, setQ] = useState(params.get('q') || '');
  const [skill, setSkill] = useState('');
  const [city, setCity] = useState('all');
  const [workMode, setWorkMode] = useState('all');
  const [employmentType, setEmploymentType] = useState('all');
  const [graduationYear, setGraduationYear] = useState('');
  const [fresherOnly, setFresherOnly] = useState(false);
  const [eligibleOnly, setEligibleOnly] = useState(params.get('eligibleOnly') === 'true');
  const [sortBy, setSortBy] = useState<'recent' | 'match' | 'deadline'>(
    (params.get('sortBy') as any) || 'match'
  );
  const [page, setPage] = useState(1);
  const [syncingLive, setSyncingLive] = useState(false);

  const currentFilters: SearchFilters = { q, skill, city, workMode, employmentType, graduationYear, fresherOnly, eligibleOnly, sortBy };
  const updateSavedSearches = (next: SavedSearch[]) => {
    if (!userId || !writeSavedSearches(userId, next)) {
      toast.error('Could not save searches on this device.');
      return false;
    }
    setSavedSearches(next);
    return true;
  };
  const saveSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const name = searchName.trim();
    if (!name) return;
    if (savedSearches.length >= 8) {
      toast.error('Remove a saved search before adding another.');
      return;
    }
    if (updateSavedSearches([...savedSearches, { id: crypto.randomUUID(), name, filters: currentFilters }])) {
      setSearchName('');
      setShowSaveSearch(false);
      toast.success('Search saved on this device.');
    }
  };
  const applySearch = ({ filters }: SavedSearch) => {
    setQ(filters.q);
    setSkill(filters.skill);
    setCity(filters.city);
    setWorkMode(filters.workMode);
    setEmploymentType(filters.employmentType);
    setGraduationYear(filters.graduationYear);
    setFresherOnly(filters.fresherOnly);
    setEligibleOnly(filters.eligibleOnly);
    setSortBy(filters.sortBy);
    setPage(1);
  };

  const handleSyncLive = async () => {
    setSyncingLive(true);
    try {
      const res = await api.post<{
        sourcesSynced: number;
        insertedCount: number;
        updatedCount: number;
        failedCount: number;
      }>('/jobs/sync-live');
      toast.success(
        `Synced ${res.sourcesSynced} live source(s): ${res.insertedCount} new real jobs added, ${res.updatedCount} updated.`
      );
      if (res.failedCount > 0) {
        toast.warning(`${res.failedCount} source(s) could not be reached. Check Admin → Ingestion Logs.`);
      }
      qc.invalidateQueries({ queryKey: ['jobs'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err: any) {
      toast.error(err.message || 'Live sync failed');
    } finally {
      setSyncingLive(false);
    }
  };

  const queryPayload = {
    q,
    skill,
    city,
    workMode,
    employmentType,
    graduationYear: graduationYear ? Number(graduationYear) : undefined,
    fresherOnly,
    eligibleOnly,
    sortBy,
    page,
    limit: 12,
  };

  const { data, isLoading } = useQuery({
    queryKey: ['jobs', queryPayload],
    queryFn: () =>
      api.post<{
        items: Job[];
        pagination: { total: number; page: number; limit: number; totalPages: number };
        hasOnlyDemoData: boolean;
      }>('/jobs/search', queryPayload),
  });

  const handleToggleSave = async (job: Job) => {
    try {
      if (job.isSaved) {
        await api.del(`/jobs/saved/${job._id}`);
        toast.success('Removed from saved jobs');
      } else {
        await api.post('/jobs/saved', { jobId: job._id });
        toast.success('Job saved');
      }
      qc.invalidateQueries({ queryKey: ['jobs'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const resetFilters = () => {
    setQ('');
    setSkill('');
    setCity('all');
    setWorkMode('all');
    setEmploymentType('all');
    setGraduationYear('');
    setFresherOnly(false);
    setEligibleOnly(false);
    setSortBy('match');
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
<<<<<<< Updated upstream
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Explore jobs</h1>
          <p className="text-sm text-muted-foreground">
            Search openings by role, skill and location. Review the source and match details before applying.
          </p>
=======
        <div className="flex items-start gap-3.5">
          <JobsIcon className="mt-0.5 h-11 w-11" />
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Discover Live Jobs</h1>
            <p className="text-sm text-muted-foreground">
              India-only verified openings directly from official company career APIs (Razorpay, Meesho, CRED, Zeta, MongoDB, Stripe, Okta, Zscaler, Databricks, Twilio, GitLab & more) with real company logos.
            </p>
          </div>
>>>>>>> Stashed changes
        </div>
        <Button onClick={handleSyncLive} disabled={syncingLive}>
          <RefreshCw className={`h-4 w-4 ${syncingLive ? 'animate-spin' : ''}`} />
          {syncingLive ? 'Syncing Real Jobs...' : 'Sync Live Jobs'}
        </Button>
      </div>

      <section className="glass-card-3d rounded-2xl p-4" aria-label="Saved searches">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Saved searches</h2>
            <p className="text-xs text-muted-foreground">Reuse your filters on this device.</p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setShowSaveSearch(!showSaveSearch)}>
            <BookmarkPlus className="h-4 w-4" /> Save current search
          </Button>
        </div>
        {showSaveSearch && (
          <form onSubmit={saveSearch} className="mt-3 flex gap-2">
            <Input aria-label="Search name" placeholder="Name this search" value={searchName} maxLength={50} onChange={(e) => setSearchName(e.target.value)} required />
            <Button type="submit" size="sm">Save</Button>
          </form>
        )}
        {savedSearches.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {savedSearches.map((search) => (
              <div key={search.id} className="glass-pill flex items-center rounded-full">
                <button className="px-3 py-1.5 text-xs font-medium" onClick={() => applySearch(search)}>{search.name}</button>
                <button className="rounded-full p-1.5" aria-label={'Remove ' + search.name} onClick={() => updateSavedSearches(savedSearches.filter((item) => item.id !== search.id))}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {data?.hasOnlyDemoData && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            Showing <strong>clearly labelled Sample Data</strong> for development preview. No live external job board credentials are configured yet.
          </span>
        </div>
      )}

      {/* Search & Filters panel */}
      <div className="glass-panel rounded-[26px] p-5 space-y-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search title, company, or keyword (e.g. React, SDE 1)..."
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Input
            placeholder="Filter by skill (e.g. Python, SQL)"
            value={skill}
            onChange={(e) => {
              setSkill(e.target.value);
              setPage(1);
            }}
          />
          <Select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
          >
            <option value="match">Sort: Best AI Match</option>
            <option value="recent">Sort: Most Recent</option>
            <option value="deadline">Sort: Upcoming Deadline</option>
          </Select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1">
            <Label>City</Label>
            <Select value={city} onChange={(e) => { setCity(e.target.value); setPage(1); }}>
              {CITIES.map((c) => (
                <option key={c} value={c}>{c === 'all' ? 'All Indian Cities' : c}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Work Mode</Label>
            <Select value={workMode} onChange={(e) => { setWorkMode(e.target.value); setPage(1); }}>
              <option value="all">All Modes</option>
              <option value="remote">Work from Home / Remote</option>
              <option value="hybrid">Hybrid</option>
              <option value="onsite">Work from Office</option>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Employment Type</Label>
            <Select value={employmentType} onChange={(e) => { setEmploymentType(e.target.value); setPage(1); }}>
              <option value="all">All Types</option>
              <option value="full-time">Full-time</option>
              <option value="internship">Internship</option>
              <option value="graduate-trainee">Graduate Trainee</option>
              <option value="entry-level">Entry Level</option>
              <option value="apprenticeship">Apprenticeship</option>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Graduation Batch</Label>
            <Select value={graduationYear} onChange={(e) => { setGraduationYear(e.target.value); setPage(1); }}>
              <option value="">Any Batch</option>
              {[2025, 2026, 2027, 2028].map((y) => (
                <option key={y} value={y}>{y} Batch</option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col justify-end gap-1.5">
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={fresherOnly}
                onChange={(e) => { setFresherOnly(e.target.checked); setPage(1); }}
              />
              Fresher Only (0–1 yr)
            </label>
            <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={eligibleOnly}
                onChange={(e) => { setEligibleOnly(e.target.checked); setPage(1); }}
              />
              Hide Ineligible Jobs
            </label>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {data?.pagination.total ?? 0} opportunities found
          </span>
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset Filters
          </Button>
        </div>
      </div>

      {/* Job cards */}
      {isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-52 w-full" />
          ))}
        </div>
      ) : data?.items?.length ? (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {data.items.map((job) => (
              <JobCard key={job._id} job={job} onToggleSave={handleToggleSave} />
            ))}
          </div>

          {data.pagination.totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
              >
                Previous
              </Button>
              <span className="text-xs text-muted-foreground">
                Page {data.pagination.page} of {data.pagination.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </>
      ) : (
        <EmptyState
          icon={<Search className="h-6 w-6" />}
          title="No jobs matched your filters"
          description="Try clearing a filter or connect live Greenhouse/Lever/Ashby boards in the Admin Console."
          action={<Button variant="outline" onClick={resetFilters}>Reset Filters</Button>}
        />
      )}
    </div>
  );
}
