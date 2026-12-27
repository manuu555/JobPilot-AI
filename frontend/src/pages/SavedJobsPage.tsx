import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Bookmark } from 'lucide-react';
import { api } from '@/lib/api';
import { JobCard } from '@/components/JobCard';
import { SavedIcon } from '@/components/NavIcons';
import { Button } from '@/components/ui/button';
import { EmptyState, Skeleton } from '@/components/ui/feedback';
import type { Job, JobMatch } from '@/types';

export default function SavedJobsPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['saved-jobs'],
    queryFn: () =>
      api.get<{ items: Array<{ saved: { _id: string }; job: Job; match: JobMatch | null }> }>(
        '/jobs/saved'
      ),
  });

  const handleUnsave = async (job: Job) => {
    await api.del(`/jobs/saved/${job._id}`);
    toast.success('Removed from saved jobs');
    qc.invalidateQueries({ queryKey: ['saved-jobs'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3.5">
        <SavedIcon className="h-11 w-11" />
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Saved Jobs</h1>
          <p className="text-sm text-muted-foreground">Bookmarked opportunities ready for review and application.</p>
        </div>
      </div>

      {isLoading ? (
        <Skeleton className="h-60 w-full" />
      ) : !data?.items?.length ? (
        <EmptyState
          icon={<Bookmark className="h-6 w-6" />}
          title="No saved jobs yet"
          description="Bookmark any interesting role from Discover Jobs to keep it handy here."
          action={<Button asChild><Link to="/jobs">Discover Jobs</Link></Button>}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {data.items.map(({ job, match }) => (
            <JobCard
              key={job._id}
              job={{ ...job, match, isSaved: true }}
              onToggleSave={handleUnsave}
            />
          ))}
        </div>
      )}
    </div>
  );
}
