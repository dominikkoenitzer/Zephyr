import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { Toaster, toast } from 'sonner';
import TaskList from './TaskList';
import { localStorageService } from '../../services/localStorage';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Closing the editor by Escape, the X or a click outside must not drop what was typed without a word.
const task = (id, title) => ({
  id, title, description: '', priority: 'medium', dueDate: null, completed: false, tags: [], subtasks: [],
  createdAt: '2026-12-01T08:00:00.000Z',
});

let container;
let root;

const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 300); }); });
const dialog = () => document.querySelector('[role="dialog"]');
const inDialog = (label) => [...dialog().querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const open = (title) => act(() => document.querySelector(`button[aria-label='Edit "${title}"']`).click());
const escape = () => act(() => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
});
const describeAs = (value) => act(() => {
  const input = document.getElementById('edit-task-description');
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
const notice = () => [...document.querySelectorAll('[data-sonner-toast]')]
  .find((t) => t.dataset.removed !== 'true' && t.textContent.includes('Edit not saved'));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  localStorageService.saveTasks([task('a', 'Send the invoice'), task('b', 'Water the plants')]);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(<MemoryRouter initialEntries={['/tasks']}><TaskList /><Toaster /></MemoryRouter>);
  });
});

afterEach(async () => {
  act(() => { toast.dismiss(); });
  await settle();
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('an editor closed with changes in it', () => {
  it('says so on Escape, and Reopen brings back what was typed', async () => {
    open('Send the invoice');
    describeAs('To the new address');
    escape();
    await settle();
    expect(dialog()).toBeNull();
    expect(notice()?.textContent).toContain('Send the invoice');
    act(() => notice().querySelector('[data-action]').click());
    await settle();
    expect(document.getElementById('edit-task-description').value).toBe('To the new address');
    expect(notice()).toBeUndefined();
    act(() => inDialog('Save').click());
    await settle();
    expect(localStorageService.getTasks()[0].description).toBe('To the new address');
    expect(document.activeElement.dataset.taskCheck).toBe('a');
  });

  it('says so on the X', async () => {
    open('Send the invoice');
    describeAs('To the new address');
    act(() => inDialog('Close').click());
    await settle();
    expect(notice()).toBeTruthy();
  });

  it('says nothing when nothing was changed, or on Cancel', async () => {
    open('Send the invoice');
    escape();
    await settle();
    expect(notice()).toBeUndefined();
    open('Send the invoice');
    describeAs('To the new address');
    act(() => inDialog('Cancel').click());
    await settle();
    expect(notice()).toBeUndefined();
  });

  it('ends the offer when another task is opened', async () => {
    open('Send the invoice');
    describeAs('To the new address');
    escape();
    await settle();
    expect(notice()).toBeTruthy();
    open('Water the plants');
    await settle();
    expect(notice()).toBeUndefined();
  });
});
