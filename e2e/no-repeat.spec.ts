import { expect, test } from '@playwright/test';
import { currentIndex, currentTarget, endRun, frozenClock, playFor, targetsFor, typeChord } from './helpers';

const stored = (settings: object) =>
  JSON.stringify({ version: 1, settings: { showShortcuts: false, ...settings }, bests: {}, neumes: {} });

test('repeats are on by default, and a default load is the draw that allows them', async ({ page }) => {
  await page.goto('/?seed=1');
  await expect(page.getByTestId('repeats')).toHaveAttribute('aria-pressed', 'true');
  expect((await currentTarget(page)).id).toBe(targetsFor(1)[0].id);
});

test('turning repeats off restarts the test', async ({ page }) => {
  await page.goto('/?seed=1');
  await typeChord(page, await currentTarget(page));
  await page.getByTestId('repeats').click();
  await expect(page.getByTestId('repeats')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('attempts')).toHaveText('0');
  await expect(page.locator('[data-state="current"]')).toHaveAttribute('data-index', '0');
});

test('with repeats off, 100 typed D-drill neumes across row advances never show the same neume twice in a row', async ({ page }) => {
  await frozenClock(page); // typing 100 neumes must not run out of time
  await page.goto('/?seed=1');
  await page.getByTestId('drill-KeyD').click();
  await page.getByTestId('time-15').click();
  await page.getByTestId('repeats').click();
  let previous = '';
  for (let played = 0; played < 100; played++) {
    const target = await currentTarget(page);
    expect(target.id).not.toBe(previous);
    previous = target.id;
    await typeChord(page, target);
  }
  expect(await currentIndex(page)).toBe(100);
  await endRun(page);
});

test('the setting persists across reload, together with drill and time', async ({ page }) => {
  await page.goto('/?seed=1');
  await page.getByTestId('drill-KeyR').click();
  await page.getByTestId('time-15').click();
  await page.getByTestId('repeats').click();
  await page.reload();
  await expect(page.getByTestId('repeats')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('drill-KeyR')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('time-15')).toHaveAttribute('aria-pressed', 'true');
});

test('an invalid stored value leaves repeats on, and the drill and time are kept', async ({ page }) => {
  await page.addInitScript((text) => localStorage.setItem('neume-type.progress', text), stored({ drillId: 'KeyR', duration: 15, noRepeats: 'yes' }));
  await page.goto('/?seed=1');
  await expect(page.getByTestId('repeats')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('drill-KeyR')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('time-15')).toHaveAttribute('aria-pressed', 'true');
});

test('the best key stays drill:time: a run with repeats off can set a best, and it is shared with repeats on', async ({ page }) => {
  await frozenClock(page);
  await page.goto('/?seed=1');
  await page.getByTestId('time-15').click();
  await page.getByTestId('repeats').click();
  await playFor(page, 10);
  await endRun(page);
  await expect(page.getByTestId('best-rate')).toBeVisible();
  await expect(page.getByTestId('new-best')).toBeVisible();
  const best = await page.getByTestId('best-rate').textContent();
  await page.getByTestId('repeats').click(); // on again, same drill and time
  await playFor(page, 5); // clearly slower
  await endRun(page);
  await expect(page.getByTestId('new-best')).toHaveCount(0);
  await expect(page.getByTestId('best-rate')).toHaveText(best!);
});
