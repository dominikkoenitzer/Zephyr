// Ids were once a bare timestamp, so an old file can hold two tasks under one id. A merge brings in both.
import { describe, expect, it } from 'vitest';
import { mergeTaskRecords } from './backup';

const task = (id, title, day = 1) => ({ id, title, completed: false, createdAt: `2025-10-0${day}T09:00:00.000Z` });
const record = (tasks, cleared = []) => ({ tasks, cleared });
const titles = (merged) => merged.tasks.map((t) => t.title);
const FILE = record([task('1760000000000', 'Milk'), task('1760000000000', 'Bread'), task('b', 'Tea')]);

describe('merging a file with two tasks under one id', () => {
  it('adds both, and counts both', () => {
    const merged = mergeTaskRecords(record([]), FILE);
    expect(titles(merged)).toEqual(['Milk', 'Bread', 'Tea']);
    expect(merged.added).toBe(3);
  });

  it('adds nothing the second time', () => {
    const merged = mergeTaskRecords(mergeTaskRecords(record([]), FILE), FILE);
    expect(titles(merged)).toEqual(['Milk', 'Bread', 'Tea']);
    expect(merged.added).toBe(0);
  });

  it('keeps the one here and adds the other', () => {
    const merged = mergeTaskRecords(record([task('1760000000000', 'Milk', 5)]), FILE);
    expect(titles(merged)).toEqual(['Milk', 'Bread', 'Tea']);
    expect(merged.tasks[0].createdAt).toBe('2025-10-05T09:00:00.000Z');
    expect(merged).toMatchObject({ added: 2, updated: 0, removed: 0 });
  });

  it('takes a later change to the one here', () => {
    const later = { ...task('1760000000000', 'Milk'), completed: true, updatedAt: '2025-10-09T09:00:00.000Z' };
    const merged = mergeTaskRecords(record([task('1760000000000', 'Milk')]), record([later, task('1760000000000', 'Bread')]));
    expect(merged.tasks[0]).toEqual(later);
    expect(merged).toMatchObject({ added: 1, updated: 1, removed: 0 });
  });

  it('leaves both out when that id was cleared here since', () => {
    const cleared = [{ id: '1760000000000', deleted: true, clearedAt: '2025-11-01T09:00:00.000Z' }];
    const merged = mergeTaskRecords(record([], cleared), FILE);
    expect(titles(merged)).toEqual(['Tea']);
    expect(merged.cleared).toEqual(cleared);
  });
});
