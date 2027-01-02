import { expect } from '@playwright/test';
import { TASKS, seed, test } from './helpers';

const inWindow = async (page, locator) => {
  const box = await locator.boundingBox();
  const { width, height } = page.viewportSize();
  return box.x >= 0 && box.y >= 0 && box.x + box.width <= width && box.y + box.height <= height;
};

/** The point in the middle of the element belongs to it, so nothing lies over it. */
const onTop = (locator) =>
  locator.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return Boolean(hit && (el.contains(hit) || hit.contains(el)));
  });

test.describe('a phone on its side', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test('the full-screen timer keeps its clock and its controls in the window', async ({ page }) => {
    await seed(page);
    await page.goto('/focus');
    await page.getByRole('button', { name: 'Full screen' }).click();
    const view = page.getByRole('dialog', { name: 'Full screen timer' });
    await expect(view).toBeVisible();
    expect(await inWindow(page, view.getByRole('timer'))).toBe(true);
    for (const name of ['Reset timer', 'Start timer', 'Skip session', 'Exit fullscreen']) {
      expect(await inWindow(page, view.getByRole('button', { name })), name).toBe(true);
    }
  });

  test('the last notification can be scrolled clear of the bottom bar', async ({ page }) => {
    await seed(page);
    await page.goto('/');
    await page.getByRole('button', { name: /^Notifications/ }).click();
    const last = page.locator('[data-notification-delete]').last();
    await expect(last).toBeVisible();
    await last.scrollIntoViewIfNeeded();
    expect(await onTop(last)).toBe(true);
  });

  test('a preset field with the focus is not under the Save bar', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Safari passes over buttons on Tab');
    await seed(page);
    await page.goto('/focus');
    await page.getByRole('button', { name: /^Edit/ }).first().press('Enter');
    await expect(page.locator('#preset-name')).toBeFocused();
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      const focused = page.locator(':focus');
      const name = await focused.evaluate((el) => el.id || el.getAttribute('aria-label') || el.textContent);
      await expect.poll(() => onTop(focused), name).toBe(true);
    }
  });
});

test('at 200 percent zoom on a phone the task editor needs no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 195, height: 422 });
  await seed(page);
  await page.goto('/tasks?task=task-4');
  const dialog = page.getByRole('dialog', { name: 'Edit task' });
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

for (const path of ['/tasks', '/settings']) {
  test(`at 200 percent zoom on a small phone no word on ${path} leaves the window`, async ({ page }) => {
    await page.setViewportSize({ width: 180, height: 370 });
    await seed(page);
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const outside = await page.evaluate(() => [...document.querySelectorAll('main h2, main h3, main button, main p, main a, main label')]
      .filter((el) => {
        // The filter chips are a row to scroll sideways.
        if (el.closest('.overflow-x-auto')) return false;
        const words = document.createRange();
        words.selectNodeContents(el);
        return words.getBoundingClientRect().right > document.documentElement.clientWidth;
      })
      .map((el) => el.textContent));
    expect(outside).toEqual([]);
    if (path === '/settings') {
      for (const name of ['Sound', 'Tasks', 'Timer']) {
        const { height } = await page.getByRole('heading', { name, exact: true }).boundingBox();
        expect(height, name).toBeLessThan(30);
      }
    }
  });
}

test('at 200 percent zoom on a small phone the preset editor shows its numbers and its buttons whole', async ({ page }) => {
  await page.setViewportSize({ width: 180, height: 370 });
  await seed(page);
  await page.goto('/focus');
  await page.getByRole('button', { name: /^Edit/ }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('#preset-work-time')).toBeVisible();
  const cut = await dialog.evaluate((el) => [...el.querySelectorAll('input[id^="preset-"], button')]
    .filter((part) => part.id !== 'preset-name' && part.scrollWidth > part.clientWidth)
    .map((part) => part.id || part.textContent));
  expect(cut).toEqual([]);
});

test('a page opens at its top, and Back returns to the place in the list', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, { tasks: Array.from({ length: 30 }, (_, i) => ({ ...TASKS[4], id: `many-${i}`, title: `Task ${i}` })) });
  await page.goto('/tasks');
  await expect(page.getByRole('button', { name: 'Task 29', exact: true })).toBeAttached();
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.locator('nav a[href="/settings"]:visible').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(900);
});

test('a task opened from the palette leaves the list where it was', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seed(page, { tasks: Array.from({ length: 30 }, (_, i) => ({ ...TASKS[4], id: `many-${i}`, title: `Task ${i}` })) });
  await page.goto('/tasks');
  await expect(page.getByRole('button', { name: 'Task 29', exact: true })).toBeAttached();
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: /search/i }).fill('Task 17');
  await page.getByRole('option', { name: /Task 17/ }).click();
  const editor = page.getByRole('dialog', { name: 'Edit task' });
  await expect(editor).toBeVisible();
  await expect(page).toHaveURL(/\/tasks$/);
  await page.keyboard.press('Escape');
  await expect(editor).toHaveCount(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(900);
});

test('Back closes an open palette with the page it was opened on', async ({ page }) => {
  await seed(page);
  await page.goto('/');
  await page.locator('nav a[href="/tasks"]:visible').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tasks' })).toBeVisible();
  await page.keyboard.press('Control+k');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  await expect(palette).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(palette).toHaveCount(0);
});

test('a setting that full storage refuses says so, and one that was saved does not', async ({ page }) => {
  await seed(page);
  await page.goto('/settings');
  const full = page.getByText('Storage is full. Delete something and try again.');
  const sound = page.getByRole('checkbox', { name: /^Sound/ });
  const before = await sound.isChecked();
  await sound.click();
  await expect(sound).toBeChecked({ checked: !before });
  await page.waitForTimeout(500);
  await expect(full).toHaveCount(0);
  const fill = () =>
    page.evaluate(() => {
      let text = 'x'.repeat(1 << 20);
      for (let i = 0; text; i += 1) {
        try {
          localStorage.setItem(`fill-${i}`, text);
        } catch {
          text = text.slice(0, text.length >> 1);
        }
      }
    });
  await fill();
  await page.getByRole('checkbox', { name: /Start breaks/ }).click();
  await expect(full).toBeVisible();
  await page.reload();
  await expect(full).toHaveCount(0);
  await fill();
  await page.getByRole('checkbox', { name: /^Tasks/ }).click();
  await expect(full).toBeVisible();
});
