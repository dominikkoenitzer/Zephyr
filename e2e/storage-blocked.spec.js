import { test, expect } from '@playwright/test';

test('a browser that blocks site data is told once, and every page still works', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() { throw new DOMException('The operation is insecure.', 'SecurityError'); },
    });
  });
  await page.goto('/');
  await expect(page.getByText('Nothing will be kept')).toHaveCount(1);
  for (const path of ['/tasks', '/settings', '/focus']) {
    await page.goto(path);
    await expect(page.locator('main h1, main h2').first()).toBeVisible();
    await expect(page.getByText('Something went wrong')).toHaveCount(0);
  }
  await page.getByRole('button', { name: 'Start timer' }).click();
  await expect(page.getByRole('button', { name: 'Pause timer' })).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText(/24:5\d/);
  expect(errors).toEqual([]);
});
