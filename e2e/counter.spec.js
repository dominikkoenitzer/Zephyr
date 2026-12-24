import { expect } from '@playwright/test';
import { seed, test } from './helpers';

const TITLE = 'Call the doctor about the results';
const TASK = { id: 'task-x', title: TITLE, createdAt: new Date().toISOString(), completed: false, subtasks: [], description: '', priority: 'high', dueDate: null, tags: [] };

// Stands in for the counter: reports the whole address at the start and on every page change, through the app's filter.
const COUNTER = `(() => {
  let filter = (event) => event;
  const count = () => {
    const event = filter({ type: 'pageview', url: location.href });
    if (event) fetch('/_vercel/insights/view', { method: 'POST', body: JSON.stringify({ o: event.url }) });
  };
  const take = (kind, value) => { if (kind === 'beforeSend') filter = value; };
  (window.vaq || []).forEach(([kind, value]) => take(kind, value));
  window.va = take;
  count();
  const push = history.pushState.bind(history);
  history.pushState = (...args) => { push(...args); count(); };
})();`;

const ways = {
  'the start page': ['/', (page) => page.getByRole('link', { name: 'Focus on this' }).click()],
  'a task row': ['/tasks', async (page) => {
    await page.getByText(TITLE).first().hover();
    await page.getByRole('button', { name: `Start a focus session on "${TITLE}"` }).click();
  }],
  'the task dialog': ['/tasks?task=task-x', (page) => page.getByRole('dialog').getByRole('button', { name: 'Focus', exact: true }).click()],
};

for (const [name, [start, begin]] of Object.entries(ways)) {
  test(`a focus session from ${name} keeps the task out of the address and the page counter`, async ({ page }) => {
    const sent = [];
    const addresses = [];
    await page.route('**/_vercel/insights/**', (route) => {
      if (route.request().method() === 'POST') sent.push(route.request().postData());
      return route.fulfill({ contentType: 'text/javascript', body: route.request().url().endsWith('script.js') ? COUNTER : '' });
    });
    page.on('framenavigated', (frame) => addresses.push(frame.url()));
    await seed(page, { sessions: [], tasks: [TASK] });
    await page.goto(start);
    await expect.poll(() => sent.length).toBe(1);

    await begin(page);
    await expect(page.getByRole('button', { name: 'Pause timer' })).toBeVisible();
    await expect(page.getByText(TITLE).first()).toBeVisible();
    await expect.poll(() => sent.length).toBe(2);

    expect(sent.map((body) => new URL(JSON.parse(body).o)).map((url) => url.pathname + url.search + url.hash)).toEqual([new URL(start, 'http://localhost').pathname, '/focus']);
    expect(addresses.filter((address) => /title|doctor/i.test(address))).toEqual([]);
  });
}

test('"Focus on this" opened in a new tab keeps the name of the task', async ({ page, context }) => {
  await seed(page, { sessions: [], tasks: [TASK] });
  await page.goto('/');
  const address = await page.getByRole('link', { name: 'Focus on this' }).getAttribute('href');
  expect(address).not.toMatch(/title|doctor/i);
  // The test browser refuses new windows, so the tab is opened by hand with the link's address.
  const tab = await context.newPage();
  await tab.goto(address);
  await expect(tab.getByRole('button', { name: 'Pause timer' })).toBeVisible();
  await expect(tab.getByText(TITLE).first()).toBeVisible();
  await expect.poll(() => new URL(tab.url()).search).toBe('');
});
