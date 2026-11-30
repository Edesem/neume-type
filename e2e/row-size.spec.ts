import { expect, test, type Page } from '@playwright/test';
import { VISIBLE_ROWS, type RowSize } from '../src/core/session';
import {
  counts, currentIndex, currentTarget, endRun, expectGrid, frozenClock, playFor, targetsFor, typeChord,
} from './helpers';

const SEED = 1;
const WIDE = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 800 };

const grid = (page: Page) => page.getByTestId('neume-grid');
/** Which visible row (0 to 2) holds the current neume. */
const currentLine = (page: Page) =>
  page.locator('[data-state="current"]').evaluate((el) => {
    const line = el.parentElement!;
    return [...line.parentElement!.children].indexOf(line);
  });

test.beforeEach(async ({ page }) => {
  await frozenClock(page);
});

// 576px is 36rem, the widest narrow screen.
for (const [width, rowSize] of [[1280, 8], [577, 8], [576, 4], [390, 4], [320, 4]] as const) {
  test(`at ${width}px there are three rows of ${rowSize}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/?seed=${SEED}`);
    await expect(grid(page)).toHaveAttribute('data-row-size', String(rowSize));
    await expectGrid(page, SEED, 0, rowSize);
  });
}

const resizes: [string, { width: number; height: number }, { width: number; height: number }, RowSize][] = [
  ['narrowing', WIDE, PHONE, 4],
  ['widening', PHONE, WIDE, 8],
];
for (const [name, from, to, rowSizeAfter] of resizes) {
  test(`${name} the window mid-run keeps the run, the clock, the current neume and the next ones`, async ({ page }) => {
    await page.setViewportSize(from);
    await page.goto(`/?seed=${SEED}&debug`);
    await playFor(page, 12);
    await page.clock.runFor(3000);
    await expect(page.getByTestId('countdown')).toHaveText('27');
    const current = (await currentTarget(page)).id;

    await page.setViewportSize(to);

    await expect(grid(page)).toHaveAttribute('data-row-size', String(rowSizeAfter));
    await expect(page.locator('[data-index]')).toHaveCount(VISIBLE_ROWS * rowSizeAfter);
    await expect(page.getByTestId('countdown')).toHaveText('27');
    await expect(page.getByTestId('done')).toHaveCount(0);
    expect(await counts(page)).toEqual({ attempts: 12, errors: 0 });
    expect(await currentIndex(page)).toBe(12);
    expect((await currentTarget(page)).id).toBe(current);
    await expect(page.locator('[data-state="current"]')).toBeVisible();
    expect([0, 1]).toContain(await currentLine(page));
    await page.clock.runFor(1000);
    await expect(page.getByTestId('countdown')).toHaveText('26'); // still counting, not reset

    const targets = targetsFor(SEED, 40);
    for (let i = 12; i < targets.length; i++) {
      const target = await currentTarget(page);
      expect(target.id, `neume ${i}`).toBe(targets[i].id);
      await typeChord(page, target);
      expect([0, 1]).toContain(await currentLine(page));
    }
    expect(await counts(page)).toEqual({ attempts: 40, errors: 0 });
  });
}

test('resizing on the results screen keeps the results, and a restart uses the new row size', async ({ page }) => {
  await page.setViewportSize(WIDE);
  await page.goto(`/?seed=${SEED}`);
  await playFor(page, 3);
  await endRun(page);
  const results = await page.getByTestId('done').textContent();
  await page.setViewportSize(PHONE);
  await expect(page.getByTestId('done')).toHaveText(results!);
  await expect(grid(page)).toHaveCount(0);
  await page.getByTestId('restart').click();
  await expect(grid(page)).toHaveAttribute('data-row-size', '4');
  await expect(page.locator('[data-index]')).toHaveCount(VISIBLE_ROWS * 4);
});

test('with rows of 4, the 8th neume turns the third row into the first', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto(`/?seed=${SEED}`);
  await playFor(page, 7);
  expect(await currentLine(page)).toBe(1);
  await expectGrid(page, SEED, 0, 4);
  await playFor(page, 1);
  expect(await currentLine(page)).toBe(0);
  expect(await currentIndex(page)).toBe(8);
  await expectGrid(page, SEED, 8, 4);
});

test('old count-based bests are deleted on load, and everything else is kept', async ({ page }) => {
  const best = (neumesPerMinute: number) => ({ neumesPerMinute, accuracyPercent: 100, totalSeconds: 30, date: 'd' });
  const stored = {
    version: 1,
    settings: { drillId: 'all', showShortcuts: true, duration: 30 },
    bests: { 'all:20': best(777), 'all:30s': best(500) },
    neumes: { ison: { attempts: 5, errors: 4 } },
  };
  await page.addInitScript((text) => localStorage.setItem('neume-type.progress', text), JSON.stringify(stored));
  await page.goto(`/?seed=${SEED}`);
  await expect(grid(page)).toBeVisible();
  const after = await page.evaluate(() => ({
    saved: JSON.parse(localStorage.getItem('neume-type.progress')!),
    corrupt: localStorage.getItem('neume-type.progress.corrupt'),
  }));
  expect(after.saved).toEqual({ ...stored, bests: { 'all:30s': best(500) } });
  expect(after.corrupt).toBeNull();
  await playFor(page, 3);
  await endRun(page);
  await expect(page.getByTestId('best-rate')).toHaveText('500.0');
  await expect(page.getByTestId('done')).not.toContainText('777');
});
