import { beforeEach, describe, expect, it } from 'vitest';
import { readSavedSearches, writeSavedSearches, type SavedSearch } from '../lib/savedSearches';
import { readRecentJobs, recordRecentJob } from '../lib/recentJobs';

beforeEach(() => localStorage.clear());

describe('Local job preferences', () => {
  it('saves named filters for the current account', () => {
    const search: SavedSearch = {
      id: 'one', name: 'Remote Python',
      filters: { q: 'Python', skill: '', city: 'all', workMode: 'remote', employmentType: 'all',
        graduationYear: '', fresherOnly: true, eligibleOnly: true, sortBy: 'match' },
    };
    expect(writeSavedSearches('a', [search])).toBe(true);
    expect(readSavedSearches('a')).toEqual([search]);
    expect(readSavedSearches('b')).toEqual([]);
  });

  it('keeps recently viewed roles unique and limits the list', () => {
    for (let i = 0; i < 7; i++) {
      recordRecentJob('a', { id: String(i), title: 'Engineer', company: 'Example', location: 'Pune' });
    }
    recordRecentJob('a', { id: '4', title: 'Engineer', company: 'Example', location: 'Pune' });
    expect(readRecentJobs('a').map((job) => job.id)).toEqual(['4', '6', '5', '3', '2']);
    expect(readRecentJobs('b')).toEqual([]);
  });
});
