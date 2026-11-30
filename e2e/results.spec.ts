import { expect, test, type Page } from '@playwright/test';
import { counts, currentIndex, currentTarget, endRun, frozenClock, playFor, typeChord } from './helpers';
import { VIEW_MAX } from '../src/core/session';

/** A `playFor` hook that presses one wrong key first at each listed index. */
const wrongKeyAt = (page: Page, indexes: number[]) => async (i: number) => {
  if (indexes.includes(i)) await page.keyboard.press('KeyH');
};

const gridText = (page: Page) => page.getByTestId('neume-grid').textContent();

/** A whole run: 20 neumes, with the given hook, and then the time runs out. */
async function fullRun(page: Page, beforeEach?: (index: number) => Promise<unknown>) {
  await playFor(page, 20, beforeEach);
  await endRun(page);
}

test.beforeEach(async ({ page }) => {
  await frozenClock(page);
  await page.goto('/?seed=1');
});

test('criterion 5: after 20 correct and 1 wrong the results show accuracy 95.2%', async ({ page }) => {
  await fullRun(page, wrongKeyAt(page, [7]));
  await expect(page.getByTestId('result-accuracy')).toHaveText('95.2%');
  await expect(page.getByTestId('result-time')).toHaveText(/^\d+\.\d{2}$/);
  await expect(page.getByTestId('result-rate')).toHaveText(/^\d+\.\d$/);
  await expect(page.getByTestId('neume-grid')).toHaveCount(0); // results replace the test
});

test('keys on the results screen change nothing', async ({ page }) => {
  await fullRun(page, wrongKeyAt(page, [7]));
  const accuracy = await page.getByTestId('result-accuracy').textContent();
  const time = await page.getByTestId('result-time').textContent();
  const before = await counts(page);

  await page.keyboard.press('KeyJ');
  await page.keyboard.press('KeyH');
  await page.keyboard.press('Space');

  expect(await counts(page)).toEqual(before);
  await expect(page.getByTestId('result-accuracy')).toHaveText(accuracy!);
  await expect(page.getByTestId('result-time')).toHaveText(time!);
});

test('criterion 8: restart after a run gives a new test with zeroed counts', async ({ page }) => {
  await fullRun(page, wrongKeyAt(page, [3, 9]));
  await expect(page.getByTestId('result-accuracy')).toBeVisible();

  await page.getByTestId('restart').click();

  await expect(page.getByTestId('result-accuracy')).toHaveCount(0);
  await expect(page.getByTestId('done')).toHaveCount(0);
  expect(await counts(page)).toEqual({ attempts: 0, errors: 0 });
  expect(await currentIndex(page)).toBe(0);
  await expect(page.locator('[data-index]')).toHaveCount(VIEW_MAX);
});

test('criterion 8: restart during a test draws a new test and zeroes counts', async ({ page }) => {
  const first = await gridText(page);
  await typeChord(page, await currentTarget(page));
  await page.keyboard.press('KeyH');
  expect(await counts(page)).toEqual({ attempts: 2, errors: 1 });

  await page.getByTestId('restart').click();

  expect(await counts(page)).toEqual({ attempts: 0, errors: 0 });
  expect(await currentIndex(page)).toBe(0);
  expect(await gridText(page)).not.toBe(first);
});

test('restart is visible during the test and on the results screen', async ({ page }) => {
  await expect(page.getByTestId('restart')).toBeVisible();
  await fullRun(page);
  await expect(page.getByTestId('restart')).toBeVisible();
});

test('the restart button is blurred after a click so Space cannot re-trigger it', async ({ page }) => {
  await page.getByTestId('restart').click();
  await page.keyboard.press('KeyH'); // one error
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.keyboard.press('Space'); // would click a focused button and restart
  await expect(page.getByTestId('errors')).toHaveText('1');
  await expect(page.getByTestId('restart')).not.toBeFocused();
});

test('a run after restart gets its own full countdown', async ({ page }) => {
  const countdown = page.getByTestId('countdown');
  await playFor(page, 2);
  await page.clock.runFor(5000);
  await page.getByTestId('restart').click();
  await expect(countdown).toHaveCount(0);
  await playFor(page, 3);
  await expect(countdown).toHaveText('30');
  // The first run's deadline passes 25 s from here; this run must outlive it and end on its own.
  await page.clock.runFor(29_900);
  await expect(countdown).toHaveText('1');
  await expect(page.getByTestId('done')).toHaveCount(0);
  await page.clock.runFor(200);
  await expect(page.getByTestId('done')).toBeVisible();
  await expect(page.getByTestId('result-time')).toHaveText('30.00');
  await expect(page.getByTestId('result-rate')).toHaveText('6.0'); // its own 3 neumes only
  await expect(page.getByTestId('result-accuracy')).toHaveText('100.0%');
});
