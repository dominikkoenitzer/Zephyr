import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { Toaster, toast } from 'sonner';
import TaskList from './TaskList';
import { localStorageService } from '../../services/localStorage';
import { deleteAllData } from '../../lib/backup';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Text typed into the quick add or the editor must not go without a word when the page is left.
const task = (id, title) => ({
  id, title, description: '', priority: 'medium', dueDate: null, completed: false, tags: [], subtasks: [],
  createdAt: '2026-12-01T08:00:00.000Z',
});

let container;
let root;
let router;

const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 300); }); });
const go = async (to) => { await act(async () => { await router.navigate(to); }); await settle(); };
const type = (input, value) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
const quickAdd = () => container.querySelector('input[aria-label="Add a task"]');
const description = () => document.getElementById('edit-task-description');
const open = (title) => act(() => document.querySelector(`button[aria-label='Edit "${title}"']`).click());
const inDialog = (label) => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.trim() === label);
const notice = () => [...document.querySelectorAll('[data-sonner-toast]')]
  .find((t) => t.dataset.removed !== 'true' && t.textContent.includes('Edit not saved'));
const asksBeforeUnload = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};
const mount = () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  router = createMemoryRouter(
    [{ path: '/tasks', element: <TaskList /> }, { path: '*', element: <p>Elsewhere</p> }],
    { initialEntries: ['/', '/tasks'], initialIndex: 1 }
  );
  act(() => root.render(<><RouterProvider router={router} /><Toaster /></>));
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  localStorageService.saveTasks([task('a', 'Send the invoice'), task('b', 'Water the plants')]);
  mount();
});

afterEach(async () => {
  act(() => { toast.dismiss(); });
  await settle();
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe('leaving the task list with text in it', () => {
  it('keeps the quick add line over a page change and a reload, until it is added', async () => {
    type(quickAdd(), 'Call the bank');
    await go('/focus');
    await go('/tasks');
    expect(quickAdd().value).toBe('Call the bank');
    act(() => root.unmount());
    container.remove();
    mount();
    expect(quickAdd().value).toBe('Call the bank');
    act(() => quickAdd().form.requestSubmit());
    expect(localStorageService.getTasks().filter((t) => t.title === 'Call the bank')).toHaveLength(1);
    await go('/focus');
    await go('/tasks');
    expect(quickAdd().value).toBe('');
  });

  it('drops the quick add line with all other data', async () => {
    type(quickAdd(), 'Call the bank');
    await go('/focus');
    deleteAllData();
    await go('/tasks');
    expect(quickAdd().value).toBe('');
  });

  it('says so when Back leaves an edit, and Reopen brings it back once', async () => {
    open('Send the invoice');
    type(description(), 'To the new address');
    await go(-1);
    expect(container.textContent).toContain('Elsewhere');
    expect(notice()?.textContent).toContain('Send the invoice');
    act(() => notice().querySelector('[data-action]').click());
    await settle();
    expect(description().value).toBe('To the new address');
    expect(router.state.location.state).toBeNull();
    act(() => inDialog('Save').click());
    await settle();
    expect(localStorageService.getTasks()[0].description).toBe('To the new address');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('says nothing when Back leaves an unchanged editor, or the editor sends to Focus', async () => {
    open('Send the invoice');
    await go(-1);
    expect(notice()).toBeUndefined();
    await go('/tasks');
    open('Send the invoice');
    type(description(), 'To the new address');
    act(() => inDialog('Focus').click());
    await settle();
    expect(router.state.location.pathname).toBe('/focus');
    expect(notice()).toBeUndefined();
  });

  it('lets the browser ask before a reload only while an edit is open', () => {
    expect(asksBeforeUnload()).toBe(false);
    open('Send the invoice');
    expect(asksBeforeUnload()).toBe(false);
    type(description(), 'To the new address');
    expect(asksBeforeUnload()).toBe(true);
    act(() => inDialog('Cancel').click());
    expect(asksBeforeUnload()).toBe(false);
  });
});
