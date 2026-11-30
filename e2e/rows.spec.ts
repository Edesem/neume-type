import { expect, test, type Page } from '@playwright/test';
import { DEFAULT_ROW_SIZE as ROW, VIEW_MAX } from '../src/core/session';
import { currentIndex, currentTarget, expectGrid, frozenClock, playFor, typeChord } from './helpers';

const SEED = 1;
const currentIn = (page: Page, line: number) => page.getByTestId('neume-line').nth(line).locator('[data-state="current"]');

test.beforeEach(async ({ page }) => {
  await frozenClock(page); // long typing here must never run out of time
  await page.goto(`/?seed=${SEED}`);
});

test('a load shows three rows of eight neumes', async ({ page }) => {
  await expectGrid(page, SEED, 0, ROW);
});

test('typing 15 neumes puts the current one at the end of the second row without advancing', async ({ page }) => {
  await playFor(page, 2 * ROW - 1);
  await expect(currentIn(page, 1)).toHaveAttribute('data-index', String(2 * ROW - 1));
  await expectGrid(page, SEED, 0, ROW);
});

test('a wrong key at the end of the second row does not advance', async ({ page }) => {
  await playFor(page, 2 * ROW - 1);
  await page.keyboard.press('KeyH');
  await expect(currentIn(page, 1)).toHaveAttribute('data-error', 'true');
  await expectGrid(page, SEED, 0, ROW);
});

test('the 16th neume turns the third row into the first, with two new rows below', async ({ page }) => {
  const third = await page.getByTestId('neume-line').nth(2).textContent();
  await playFor(page, 2 * ROW);
  await expect(currentIn(page, 0)).toHaveAttribute('data-index', String(2 * ROW));
  await expect(page.getByTestId('neume-line').nth(0)).toHaveText(third!);
  await expectGrid(page, SEED, 2 * ROW, ROW);
});

test('after many advances there are still three rows of eight, from the same draw', async ({ page }) => {
  await playFor(page, 70); // four advances
  expect(await currentIndex(page)).toBe(70);
  await expectGrid(page, SEED, 8 * ROW, ROW);
});

test('with avoid repeats on, 100 typed D-drill neumes across row advances never repeat', async ({ page }) => {
  await page.getByTestId('drill-KeyD').click();
  await page.getByTestId('no-repeats').click();
  let previous = '';
  for (let i = 0; i < 100; i++) {
    const target = await currentTarget(page);
    expect(target.id, `neume ${i}`).not.toBe(previous);
    previous = target.id;
    await typeChord(page, target);
  }
  expect(await currentIndex(page)).toBe(100);
  await expect(page.locator('[data-index]')).toHaveCount(VIEW_MAX);
});
