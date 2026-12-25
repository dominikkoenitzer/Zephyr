import { expect, test } from '@playwright/test';

const button = (page, name) => page.getByRole('button', { name, exact: true });
const sessions = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('zephyr_focus_sessions') || '[]'));

test.describe('Focus open in two tabs', () => {
  test('both show one timer, whichever tab starts, pauses or resets it', async ({ context }) => {
    const a = await context.newPage();
    const b = await context.newPage();
    await a.goto('/focus');
    await b.goto('/focus');

    await button(b, 'Start timer').click();
    await expect(button(a, 'Pause timer')).toBeVisible();
    await button(a, 'Pause timer').click();
    await expect(button(b, 'Start timer')).toBeVisible();
    await button(a, 'Start timer').click();
    await expect(button(b, 'Pause timer')).toBeVisible();
    await button(b, 'Reset timer').click();
    await expect(button(a, 'Start timer')).toBeVisible();
    await expect(a.getByRole('timer')).toHaveText('25:00');
  });

  test('a task picked in one tab joins the session another tab started and closed', async ({ context }) => {
    const a = await context.newPage();
    await a.goto('/tasks');
    await a.getByRole('textbox', { name: 'Add a task' }).fill('Water the plants');
    await a.keyboard.press('Enter');
    await a.goto('/focus');
    const b = await context.newPage();
    await b.goto('/focus');
    await button(b, 'Start timer').click();
    await expect(button(a, 'Pause timer')).toBeVisible();
    await b.close();

    await a.getByRole('combobox', { name: 'Task for this session' }).click();
    await a.getByRole('option', { name: 'Water the plants' }).click();
    const saved = () => a.evaluate(() => JSON.parse(localStorage.getItem('zephyr_timer_state')));
    await expect.poll(async () => (await saved()).focusTask?.title).toBe('Water the plants');
    expect((await saved()).isRunning).toBe(true);
    expect(await sessions(a)).toHaveLength(0);
  });
});

test('on a phone, another preset asks before it ends the session', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/focus');
  await button(page, 'Start timer').click();
  await button(page, 'Short Focus').click();
  const question = page.getByRole('dialog', { name: 'End this session?' });
  await expect(button(question, 'Keep going')).toBeFocused();
  await button(question, 'Keep going').click();
  await expect(question).toBeHidden();
  await expect(button(page, 'Pause timer')).toBeVisible();

  await button(page, 'Short Focus').click();
  await button(question, 'End session').click();
  await expect(button(page, 'Start timer')).toBeVisible();
  await expect(page.getByRole('timer')).toHaveText('15:00');
});
