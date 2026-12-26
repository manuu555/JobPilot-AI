export interface SearchFilters {
  q: string;
  skill: string;
  city: string;
  workMode: string;
  employmentType: string;
  graduationYear: string;
  fresherOnly: boolean;
  eligibleOnly: boolean;
  sortBy: 'recent' | 'match' | 'deadline';
}

export interface SavedSearch {
  id: string;
  name: string;
  filters: SearchFilters;
}

const storageKey = (userId: string) => 'jobpilot_saved_searches_' + userId;

export function readSavedSearches(userId: string): SavedSearch[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey(userId)) || '[]');
    return Array.isArray(value)
      ? value.filter((item): item is SavedSearch => Boolean(item && typeof item.id === 'string' &&
          typeof item.name === 'string' && item.filters && typeof item.filters.q === 'string' &&
          typeof item.filters.skill === 'string' && typeof item.filters.city === 'string' &&
          typeof item.filters.workMode === 'string' && typeof item.filters.employmentType === 'string' &&
          typeof item.filters.graduationYear === 'string' && typeof item.filters.fresherOnly === 'boolean' &&
          typeof item.filters.eligibleOnly === 'boolean' && ['recent', 'match', 'deadline'].includes(item.filters.sortBy)))
          .slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

export function writeSavedSearches(userId: string, searches: SavedSearch[]): boolean {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(searches.slice(0, 8)));
    return true;
  } catch {
    return false;
  }
}
