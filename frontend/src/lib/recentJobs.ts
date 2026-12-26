export interface RecentJob {
  id: string;
  title: string;
  company: string;
  location: string;
}

const keyFor = (userId: string) => 'jobpilot_recent_jobs_' + userId;

export function readRecentJobs(userId: string): RecentJob[] {
  if (!userId) return [];
  try {
    const value: unknown = JSON.parse(localStorage.getItem(keyFor(userId)) || '[]');
    return Array.isArray(value)
      ? value.filter((job): job is RecentJob => Boolean(job && typeof job.id === 'string' &&
          typeof job.title === 'string' && typeof job.company === 'string' && typeof job.location === 'string')).slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

export function recordRecentJob(userId: string, job: RecentJob): void {
  if (!userId) return;
  try {
    const jobs = [job, ...readRecentJobs(userId).filter((item) => item.id !== job.id)].slice(0, 5);
    localStorage.setItem(keyFor(userId), JSON.stringify(jobs));
  } catch {
    // Browsing still works when local storage is unavailable.
  }
}
