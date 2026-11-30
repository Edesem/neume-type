import { expect, test, type Page } from '@playwright/test';
import { DURATION_OPTIONS, VIEW_MAX } from '../src/core/session';
import { counts, currentIndex, endRun, frozenClock, playFor } from './helpers';

const countdown = (page: Page) => page.getByTestId('countdown');
const done = (page: Page) => page.getByTestId('done');
const top = async (page: Page) => (await page.getByTestId('neume-grid').boundingBox())!.y;

test.beforeEach(async ({ page }) => {
  await frozenClock(page);
  await page.goto('/?seed=1&debug');
});

test('the default time is 30 seconds and is shown as pressed', async ({ page }) => {
  await expect(page.locator('[data-testid^="time-"]')).toHaveText(DURATION_OPTIONS.map(String));
  await expect(page.getByTestId('time-30')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-testid^="time-"][aria-pressed="true"]')).toHaveCount(1);
  await expect(page.locator('[data-index]')).toHaveCount(VIEW_MAX);
});

test('the countdown is hidden before the first key, and showing it does not move the neumes', async ({ page }) => {
  await page.evaluate(() => document.fonts.ready);
  await expect(page.getByTestId('neume-grid')).toBeVisible();
  await expect(countdown(page)).toHaveCount(0);
  const before = await top(page);
  await page.keyboard.press('KeyH');
  await expect(countdown(page)).toBeVisible();
  expect(await top(page)).toBe(before);
});

test('the countdown sits at the top left of the neume box, in the accent colour', async ({ page }) => {
  await page.keyboard.press('KeyH');
  const box = (await page.getByTestId('neume-box').boundingBox())!;
  const count = (await countdown(page).boundingBox())!;
  expect(Math.abs(count.x - box.x)).toBeLessThanOrEqual(2);
  expect(count.y).toBeGreaterThanOrEqual(box.y - 2);
  expect(count.y + count.height).toBeLessThanOrEqual(await top(page));
  const style = await countdown(page).evaluate((el) => {
    const cs = getComputedStyle(el);
    return { colour: cs.color, digits: cs.fontVariantNumeric };
  });
  expect(style).toEqual({ colour: 'rgb(226, 183, 20)', digits: 'tabular-nums' });
});

test('the countdown reads the full time at the first key and counts down in whole seconds', async ({ page }) => {
  await page.keyboard.press('KeyH');
  await expect(countdown(page)).toHaveText('30');
  await page.clock.runFor(900);
  await expect(countdown(page)).toHaveText('30');
  await page.clock.runFor(100);
  await expect(countdown(page)).toHaveText('29');
  await page.clock.runFor(28_000);
  await expect(countdown(page)).toHaveText('1');
});

test('when the time is up the results show the chosen time, the rate and the accuracy', async ({ page }) => {
  await playFor(page, 4);
  await page.clock.runFor(29_900);
  await expect(countdown(page)).toHaveText('1');
  await expect(done(page)).toHaveCount(0);
  await page.clock.runFor(200);
  await expect(done(page)).toBeVisible();
  await expect(page.getByTestId('result-time')).toHaveText('30.00');
  await expect(page.getByTestId('result-rate')).toHaveText('8.0'); // 4 correct in half a minute
  await expect(page.getByTestId('result-accuracy')).toHaveText('100.0%');
  await expect(countdown(page)).toHaveCount(0);
});

test('a run with no correct neume shows a dash as the rate and sets no best', async ({ page }) => {
  await page.keyboard.press('KeyH');
  await endRun(page);
  await expect(page.getByTestId('result-rate')).toHaveText('—');
  await expect(page.getByTestId('result-accuracy')).toHaveText('0.0%');
  await expect(page.getByTestId('best-rate')).toHaveCount(0);
});

test('after a long gap, as in a background tab, the results show and a later key is not counted', async ({ page }) => {
  await playFor(page, 3);
  await page.clock.fastForward(31_000);
  await page.keyboard.press('KeyH');
  await expect(done(page)).toBeVisible();
  await expect(page.getByTestId('result-time')).toHaveText('30.00');
  expect(await counts(page)).toEqual({ attempts: 3, errors: 0 });
});

for (const seconds of DURATION_OPTIONS.filter((s) => s !== 30)) {
  test(`choosing ${seconds} s persists across reload and ends a run after ${seconds} s`, async ({ page }) => {
    const button = page.getByTestId(`time-${seconds}`);
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(button).not.toBeFocused();
    await page.reload();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-index]')).toHaveCount(VIEW_MAX);
    await playFor(page, 2);
    await expect(countdown(page)).toHaveText(String(seconds));
    await page.clock.runFor(seconds * 1000 - 100);
    await expect(countdown(page)).toHaveText('1');
    await expect(done(page)).toHaveCount(0);
    await page.clock.runFor(200);
    await expect(done(page)).toBeVisible();
    await expect(page.getByTestId('result-time')).toHaveText(`${seconds}.00`);
    await expect(page.getByTestId('result-accuracy')).toHaveText('100.0%');
  });
}

test('changing the drill keeps the chosen time across reload', async ({ page }) => {
  await page.getByTestId('time-15').click();
  await page.getByTestId('drill-KeyR').click();
  await page.reload();
  await expect(page.getByTestId('time-15')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('drill-KeyR')).toHaveAttribute('aria-pressed', 'true');
});

test('an invalid stored duration falls back to 30, and a stored old length is ignored', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      'neume-type.progress',
      JSON.stringify({
        version: 1,
        settings: { drillId: 'all', showShortcuts: false, length: 10, duration: 20 },
        bests: {},
        neumes: {},
      }),
    ),
  );
  await page.goto('/?seed=1');
  await expect(page.getByTestId('time-30')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-index]')).toHaveCount(VIEW_MAX);
  await page.keyboard.press('KeyH');
  await expect(countdown(page)).toHaveText('30');
});

for (const [control, click] of [
  ['the Restart button', (page: Page) => page.getByTestId('restart').click()],
  ['the title', (page: Page) => page.getByRole('button', { name: 'neumetype' }).click()],
] as const) {
  test(`${control} during a run hides the countdown, zeroes the counts and no results follow`, async ({ page }) => {
    await playFor(page, 2);
    await page.clock.runFor(5000);
    await expect(countdown(page)).toHaveText('25');
    await click(page);
    await expect(countdown(page)).toHaveCount(0);
    expect(await counts(page)).toEqual({ attempts: 0, errors: 0 });
    expect(await currentIndex(page)).toBe(0);
    await page.clock.runFor(120_000);
    await expect(done(page)).toHaveCount(0);
    await expect(countdown(page)).toHaveCount(0);
  });
}

test('changing the time during a run restarts it with the new time', async ({ page }) => {
  await playFor(page, 2);
  await page.clock.runFor(20_000);
  await page.getByTestId('time-15').click(); // shorter than the time already used
  await expect(done(page)).toHaveCount(0);
  await expect(countdown(page)).toHaveCount(0);
  expect(await counts(page)).toEqual({ attempts: 0, errors: 0 });
  expect(await currentIndex(page)).toBe(0);
  await page.keyboard.press('KeyH');
  await expect(countdown(page)).toHaveText('15');
  await endRun(page);
  await expect(page.getByTestId('result-time')).toHaveText('15.00');
});

test('bests are separate per time', async ({ page }) => {
  await page.getByTestId('time-15').click();
  await playFor(page, 10);
  await endRun(page);
  await expect(page.getByTestId('new-best')).toBeVisible();
  await expect(page.getByTestId('best-rate')).toHaveText('40.0');
  await page.getByTestId('time-30').click();
  await expect(page.getByTestId('best-rate')).toHaveCount(0); // results are gone, so nothing carries over
  // 10 per minute is far under the 15 s best: "New best" can only show if the bests are kept per time.
  await playFor(page, 5);
  await endRun(page);
  await expect(page.getByTestId('new-best')).toBeVisible();
  await expect(page.getByTestId('best-rate')).toHaveText('10.0');
});
