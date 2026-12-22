// A stored task entry that is not a record is skipped, and the list as it was is set aside once.
import { describe, it, expect, beforeEach } from 'vitest';
import { localStorageService } from './localStorage';
import { collectBackupData, readBackup } from '../lib/backup';

const good = { id: 'a', title: 'Good', completed: false, tags: [], createdAt: '2026-12-01T10:00:00.000Z' };
const alsoGood = { id: 'z', title: 'Also good', completed: false, tags: [], createdAt: '2026-12-02T10:00:00.000Z' };
const bad = [null, 'text', 5, true, [good]];
const stored = JSON.stringify({ tasks: [good, ...bad, alsoGood], lastUpdated: 1 });

describe('a stored task list with entries that are not records', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('zephyr_tasks', stored);
  });

  it('reads the tasks around them', () => {
    expect(localStorageService.getTasks().map((task) => task.title)).toEqual(['Good', 'Also good']);
  });

  it('keeps the list as it was when the next save writes it without them', () => {
    expect(localStorageService.updateTask('a', { title: 'Renamed' })).not.toBeNull();
    expect(localStorage.getItem('zephyr_tasks_damaged')).toBe(stored);
    expect(localStorageService.getTasks().map((task) => task.title)).toEqual(['Renamed', 'Also good']);
  });

  it('exports a file the import reads', () => {
    const result = readBackup(JSON.stringify({ app: 'zephyr', version: 1, data: collectBackupData() }));
    expect(result.ok).toBe(true);
    expect(JSON.parse(result.backup.data.zephyr_tasks).tasks.map((task) => task.id)).toEqual(['a', 'z']);
  });
});
