import { expect } from '@playwright/test';
import { seed, test } from './helpers';

const bell = (page) => page.getByRole('button', { name: /^Notifications/ });
const panel = (page) => page.locator('header').getByRole('heading', { name: 'Notifications' });

test.describe('the notification panel', () => {
  test('Escape closes it and hands focus back to the bell', async ({ page }) => {
    await seed(page);
    await page.goto('/tasks');
    await bell(page).click();
    await expect(panel(page)).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(panel(page)).toHaveCount(0);
    await expect(bell(page)).toBeFocused();
  });

  test('a task page that loads late leaves the focus on the bell', async ({ page }) => {
    await seed(page);
    let load;
    const held = new Promise((resolve) => { load = resolve; });
    await page.route(/\/assets\/TasksPage[^/]*\.js/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto('/tasks', { waitUntil: 'commit' });
    await bell(page).click();
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(bell(page)).toBeFocused();

    load();
    await expect(page.getByRole('textbox', { name: 'Add a task' })).toBeVisible();
    await expect(bell(page)).toBeFocused();
  });

  test('the single-key shortcuts stand down while it is open', async ({ page }) => {
    await seed(page);
    await page.goto('/tasks');
    await bell(page).click();
    await expect(panel(page)).toBeVisible();

    await page.keyboard.press('t');
    await page.keyboard.press('n');
    await page.keyboard.press('g');
    await page.keyboard.press('f');

    await expect(page).toHaveURL(/\/tasks$/);
    await expect(page.locator('html')).toHaveClass(/\blight\b/);
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
    await expect(panel(page)).toBeVisible();
  });

  test('it closes when the route changes under it', async ({ page }) => {
    await seed(page);
    await page.goto('/');
    await page.keyboard.press('g');
    await page.keyboard.press('t');
    await expect(page).toHaveURL(/\/tasks$/);

    await bell(page).click();
    await expect(panel(page)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(panel(page)).toHaveCount(0);
  });

  test("the timer's own keys stand down too while it is open", async ({ page }) => {
    await seed(page);
    await page.goto('/focus');
    await expect(page.getByRole('button', { name: 'Start timer' })).toBeVisible();
    await bell(page).click();
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press('f');
    await expect(page.getByRole('dialog', { name: 'Full screen timer' })).toHaveCount(0);
  });

  test('the panel closes when Tab leaves it, so the next button is not under it', async ({ page, browserName }) => {
    test.skip(browserName === 'webkit', 'Safari passes over buttons on Tab');
    await seed(page);
    await page.goto('/');
    await page.getByRole('button', { name: /^Notifications/ }).click();
    await expect(panel(page)).toBeVisible();
    const inHeader = () => page.evaluate(() => document.querySelector('header').contains(document.activeElement));
    for (let i = 0; i < 20 && await inHeader(); i += 1) await page.keyboard.press('Tab');
    expect(await inHeader()).toBe(false);
    await expect(panel(page)).toHaveCount(0);
  });

  test('the bell says whether the panel is open and which element it controls', async ({ page }) => {
    await seed(page);
    await page.goto('/tasks');
    await expect(bell(page)).toHaveAttribute('aria-expanded', 'false');

    await bell(page).click();
    await expect(bell(page)).toHaveAttribute('aria-expanded', 'true');
    const id = await bell(page).getAttribute('aria-controls');
    expect(id).toBeTruthy();
    await expect(page.locator(`[id="${id}"]`)).toContainText('Notifications');

    await bell(page).click();
    await expect(bell(page)).toHaveAttribute('aria-expanded', 'false');
  });
});
