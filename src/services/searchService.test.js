import { describe, it, expect, beforeEach } from 'vitest';
import { localStorageService } from './localStorage';
import { searchService } from './searchService';

beforeEach(() => {
  localStorage.clear();
});

describe('searchService', () => {
  it('finds matching tasks and ignores non-matches', () => {
    localStorageService.addTask({ title: 'Buy groceries' });
    localStorageService.addTask({ title: 'Call the dentist' });

    const res = searchService.searchAll('grocer');
    expect(res.tasks).toHaveLength(1);
    expect(searchService.getTotalCount(res)).toBe(1);
  });

  it('matches a description and a #tag, not only the title', () => {
    localStorageService.addTask({ title: 'Ping Sam', description: 'about the invoice' });
    localStorageService.addTask({ title: 'Weekly review', tags: ['invoice'] });

    const res = searchService.searchAll('invoice');
    expect(res.tasks).toHaveLength(2);
    expect(res.tasks.map((t) => t.matchType).sort()).toEqual(['description', 'tag']);
  });

  it('puts title matches first', () => {
    localStorageService.addTask({ title: 'Something else', description: 'report' });
    localStorageService.addTask({ title: 'Report to the board' });

    const res = searchService.searchAll('report');
    expect(res.tasks[0].matchType).toBe('title');
  });

  it('no longer returns note, journal or event groups (features removed)', () => {
    localStorageService.addTask({ title: 'anything at all' });
    const res = searchService.searchAll('anything');
    expect(res.notes).toBeUndefined();
    expect(res.journal).toBeUndefined();
    expect(res.events).toBeUndefined();
  });

  it('returns nothing for a blank query', () => {
    const res = searchService.searchAll('   ');
    expect(searchService.getTotalCount(res)).toBe(0);
  });

  it('takes characters that mean something in a pattern literally', () => {
    localStorage.setItem('zephyr_tasks', JSON.stringify({ tasks: [{ id: 'c', title: 'Learn c++ (basics)', tags: [] }] }));
    expect(searchService.searchAll('c++').tasks).toHaveLength(1);
    expect(searchService.searchAll('(basics').tasks).toHaveLength(1);
    expect(searchService.searchAll('[').tasks).toHaveLength(0);
  });

  it('finds a tag typed with its #, as the app shows it', () => {
    localStorageService.addTask({ title: 'Weekly review', tags: ['work'] });
    localStorageService.addTask({ title: 'Issue #12 follow-up' });

    for (const query of ['#work', '#Work', ' #work ', 'work']) {
      const res = searchService.searchAll(query);
      expect(res.tasks.map((t) => [t.title, t.matchType])).toEqual([['Weekly review', 'tag']]);
    }

    // A bare # still matches only text that holds one, and an unknown tag matches nothing.
    expect(searchService.searchAll('#').tasks.map((t) => t.title)).toEqual(['Issue #12 follow-up']);
    expect(searchService.searchAll('#nothere').tasks).toHaveLength(0);
    expect(searchService.searchAll('#12').tasks.map((t) => t.matchType)).toEqual(['title']);
  });
});

describe('searchService order and blank queries', () => {
  it('finds nothing for a query of spaces', () => {
    localStorageService.addTask({ title: 'Buy groceries' });
    expect(searchService.searchAll('   ').tasks).toEqual([]);
  });

  it('lists the most recently changed of equal matches first', () => {
    localStorageService.saveTasks([
      { id: 'old', title: 'Report one', createdAt: '2026-01-01T00:00:00.000Z' },
      { id: 'new', title: 'Report two', createdAt: '2026-06-01T00:00:00.000Z' },
      { id: 'edited', title: 'Report three', createdAt: '2025-12-01T00:00:00.000Z', updatedAt: '2026-07-01T00:00:00.000Z' },
    ]);
    expect(searchService.searchAll('report').tasks.map((t) => t.id)).toEqual(['edited', 'new', 'old']);
  });
});

describe('searchService with more than one word', () => {
  it('finds a task by its words and #tag in any order, as the palette finds commands', () => {
    localStorageService.addTask({ title: 'Email Sam', tags: ['work'] });
    localStorageService.addTask({ title: 'Email the landlord', tags: ['home'] });

    for (const query of ['Email Sam #work', 'sam email', 'email #work', 'Email  Sam']) {
      expect(searchService.searchAll(query).tasks.map((t) => t.title), query).toEqual(['Email Sam']);
    }
    expect(searchService.searchAll('email #nothere').tasks).toEqual([]);
  });

  it('puts a title that holds the words as typed before newer ones that only hold them apart', () => {
    localStorageService.saveTasks([
      { id: 'exact', title: 'Call mom', createdAt: '2026-01-01T08:00:00.000Z' },
      ...Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, title: `Mom: call back plumber ${i}`, createdAt: `2026-02-0${i + 1}T08:00:00.000Z` })),
    ]);
    expect(searchService.searchAll('call mom').tasks[0].id).toBe('exact');
  });
});
