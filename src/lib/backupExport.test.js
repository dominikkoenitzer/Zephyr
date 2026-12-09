import { describe, it, expect, beforeEach } from 'vitest';
import { collectBackupData, readBackup } from './backup';
import { localStorageService } from '../services/localStorage';

beforeEach(() => {
  localStorage.clear();
});

const exported = () => readBackup(JSON.stringify({ app: 'zephyr', version: 1, data: collectBackupData() }));

describe('collectBackupData', () => {
  it('writes stored tasks whose tags are not a list of text as the task list reads them', () => {
    const cleared = { id: 't9', completedAt: '2026-10-02T08:00:00.000Z', clearedAt: '2026-10-03T08:00:00.000Z' };
    localStorage.setItem('zephyr_tasks', JSON.stringify({
      tasks: [
        { id: 't1', title: 'Write', tags: 'work' },
        { id: 't2', title: 'Read', tags: ['home', 5] },
        { id: 't3', title: 'Call', tags: ['home'], dueDate: '2026-10-05' },
      ],
      cleared: [cleared],
      lastUpdated: 1,
    }));

    const read = exported();
    expect(read.ok).toBe(true);
    const tasks = JSON.parse(read.backup.data.zephyr_tasks);
    expect(tasks.tasks).toEqual([
      { id: 't1', title: 'Write', tags: [] },
      { id: 't2', title: 'Read', tags: ['home'] },
      { id: 't3', title: 'Call', tags: ['home'], dueDate: '2026-10-05' },
    ]);
    expect(tasks.tasks).toEqual(localStorageService.getTasks());
    expect(tasks.cleared).toEqual([cleared]);
  });
});
