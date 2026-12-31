import { expect } from '@playwright/test';
import { seed, test } from './helpers';

const palette = (page) => page.getByRole('dialog', { name: 'Command palette' });
const shortcutsSheet = (page) => page.getByRole('dialog', { name: 'Keyboard shortcuts' });

test.describe('the command palette', () => {
  test('the clear-completed count follows the tasks you tick off', async ({ page }) => {
    await seed(page);
    await page.goto('/tasks');
    await page.keyboard.press('Control+K');
    await expect(palette(page).getByRole('option', { name: 'Clear 1 completed task' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'Mark "Buy oat milk" complete' }).click();
    await page.keyboard.press('Control+K');
    await expect(palette(page).getByRole('option', { name: 'Clear 2 completed tasks' })).toBeVisible();
  });

  test('a session finished after the page loaded can be resumed', async ({ page }) => {
    await seed(page, {
      extra: {
        zephyr_timer_state: JSON.stringify({
          timeLeft: 2, isRunning: true, isBreak: false, pomodorosCompleted: 0,
          workTime: 1500, breakTime: 300, longBreakTime: 900,
          focusTask: { id: 'task-0', title: 'Draft the quarterly review' }, lastSaved: Date.now(),
        }),
      },
    });
    await page.goto('/focus');
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('zephyr_last_focus_session')), { timeout: 8000 })
      .not.toBeNull();
    await page.keyboard.press('Control+K');
    await expect(palette(page).getByRole('option', { name: 'Resume "Draft the quarterly review"' })).toBeVisible();
  });
});

test.describe('the g chord', () => {
  test('G then Shift+/ (a question mark) opens Help', async ({ page }) => {
    await seed(page);
    await page.goto('/tasks');
    await page.keyboard.press('g');
    await page.keyboard.down('Shift');
    await page.keyboard.press('Slash');
    await page.keyboard.up('Shift');
    await expect(page).toHaveURL(/\/help$/);
    await expect(shortcutsSheet(page)).toHaveCount(0);
  });

  test('G then / typed as Shift+7 on a Swiss German keyboard opens Help', async ({ page }) => {
    await seed(page);
    await page.goto('/tasks');
    // These keys go past page.keyboard, which waits for the shortcuts by itself.
    await page.locator('html[data-shortcuts="ready"]').waitFor({ state: 'attached' });
    const cdp = await page.context().newCDPSession(page);
    const key = (type, init) => cdp.send('Input.dispatchKeyEvent', { type, ...init });
    await key('keyDown', { key: 'g', code: 'KeyG', windowsVirtualKeyCode: 71, text: 'g' });
    await key('keyUp', { key: 'g', code: 'KeyG', windowsVirtualKeyCode: 71 });
    await key('rawKeyDown', { key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16, modifiers: 8 });
    await key('keyDown', { key: '/', code: 'Digit7', windowsVirtualKeyCode: 55, text: '/', modifiers: 8 });
    await key('keyUp', { key: '/', code: 'Digit7', windowsVirtualKeyCode: 55, modifiers: 8 });
    await key('keyUp', { key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
    await expect(page).toHaveURL(/\/help$/);
    await expect(palette(page)).toHaveCount(0);
  });
});

test.describe('full screen focus', () => {
  test('the global shortcuts stand down while the timer is full screen', async ({ page }) => {
    await seed(page);
    await page.goto('/focus');
    await expect(page.getByRole('button', { name: 'Start timer' })).toBeVisible();
    await page.keyboard.press('f');
    const fullScreen = page.getByRole('dialog', { name: 'Full screen timer' });
    await expect(fullScreen).toBeVisible();

    await page.keyboard.down('Shift');
    await page.keyboard.press('Slash');
    await page.keyboard.up('Shift');
    await page.keyboard.press('/');
    await page.keyboard.press('Control+K');
    await page.waitForTimeout(300);
    await expect(shortcutsSheet(page)).toHaveCount(0);
    await expect(palette(page)).toHaveCount(0);

    // The timer's own keys still work there.
    await page.keyboard.press('Space');
    await expect(fullScreen.getByRole('button', { name: 'Pause timer' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(fullScreen).toHaveCount(0);
  });
});

test.describe('the sidebar timer card', () => {
  test('Resume on a paused session starts it again', async ({ page }) => {
    await seed(page, {
      extra: {
        zephyr_timer_state: JSON.stringify({
          timeLeft: 600, isRunning: false, isBreak: false, pomodorosCompleted: 0,
          workTime: 1500, breakTime: 300, longBreakTime: 900, sessionTotal: 1500,
          focusTask: null, lastSaved: Date.now(),
        }),
      },
    });
    await page.goto('/tasks');
    const sidebar = page.getByRole('complementary', { name: 'Sidebar' });
    await expect(sidebar.getByText('Paused', { exact: true })).toBeVisible();
    await sidebar.getByRole('link', { name: 'Resume' }).click();
    await expect(page).toHaveURL(/\/focus$/);
    await expect(page.getByRole('button', { name: 'Pause timer' })).toBeVisible();
    const left = await page.evaluate(() => JSON.parse(localStorage.getItem('zephyr_timer_state')).timeLeft);
    expect(left).toBeLessThanOrEqual(600);
  });
});
