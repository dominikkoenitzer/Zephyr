import { describe, it, expect, beforeEach } from 'vitest';
import { mergeBackup } from './backup';

const DAMAGED = '{"tasks":[{"id":"t1","title":"keep me","completed":false}';

describe('Merge over a damaged task list', () => {
  beforeEach(() => localStorage.clear());

  it('sets the damaged list aside before writing the merged one', () => {
    localStorage.setItem('zephyr_tasks', DAMAGED);
    mergeBackup({ app: 'zephyr', version: 1, data: {
      zephyr_tasks: JSON.stringify({ tasks: [{ id: 'a', title: 'a', completed: false }], lastUpdated: 1 }),
    } });
    expect(localStorage.getItem('zephyr_tasks_damaged')).toBe(DAMAGED);
    expect(JSON.parse(localStorage.getItem('zephyr_tasks')).tasks.map((t) => t.id)).toEqual(['a']);
  });
});
