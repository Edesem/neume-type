import { expect, test } from '@playwright/test';
import { DEFAULT_ROW_SIZE, VISIBLE_ROWS } from '../src/core/session';
import {
  advanceTo, afterRestart, counts, currentIndex, currentTarget, endRun, frozenClock, playFor, targetsFor, typeChord,
} from './helpers';

test('show shortcuts: hint is visible before any key, with the current name and shortcut', async ({ page }) => {
  const seed = Array.from({ length: 5000 }, (_, i) => i + 1).find((s) => afterRestart(s)[0].id === 'oligonKentimaMiddle')!;
  await page.goto(`/?seed=${seed}`);
  await expect(page.getByTestId('hint')).toHaveCount(0);
  await page.getByTestId('show-shortcuts').click();
  await expect(page.getByTestId('show-shortcuts')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('hint')).toHaveText('Oligon with Kentēma: S + L');
});

test('the hint stays visible after a correct attempt while shortcuts are on', async ({ page }) => {
  await page.goto('/?seed=1');
  await page.getByTestId('show-shortcuts').click();
  await typeChord(page, await currentTarget(page));
  await expect(page.getByTestId('hint')).toBeVisible();
});

test('toggling shortcuts restarts the test', async ({ page }) => {
  await page.goto('/?seed=1');
  await page.keyboard.press('KeyH');
  expect((await counts(page)).attempts).toBe(1);
  await page.getByTestId('show-shortcuts').click();
  expect(await counts(page)).toEqual({ attempts: 0, errors: 0 });
  expect(await currentIndex(page)).toBe(0);
});

test('R drill: every target over three row advances uses R', async ({ page }) => {
  await frozenClock(page);
  await page.goto('/?seed=1');
  await page.getByTestId('drill-KeyR').click();
  await expect(page.getByTestId('drill-KeyR')).toHaveAttribute('aria-pressed', 'true');
  const threeAdvances = 3 * (VISIBLE_ROWS - 1) * DEFAULT_ROW_SIZE;
  await playFor(page, threeAdvances, async () => {
    expect((await currentTarget(page)).modifiers).toContain('KeyR');
  });
  expect((await currentTarget(page)).modifiers).toContain('KeyR');
  await endRun(page);
});

test('the default drill is all and a default load matches targetsFor', async ({ page }) => {
  await page.goto('/?seed=1');
  await expect(page.getByTestId('drill-all')).toHaveAttribute('aria-pressed', 'true');
  expect((await currentTarget(page)).id).toBe(targetsFor(1)[0].id);
});

test('results list the neume that had errors', async ({ page }) => {
  await frozenClock(page);
  await page.goto('/?seed=1');
  const second = targetsFor(1)[2];
  await advanceTo(page, 2);
  await page.keyboard.press('KeyH'); // H is never a target, so this is a wrong key
  await playFor(page, 5);
  await endRun(page);
  const item = page.getByTestId('hardest').locator(`li[data-neume-id="${second.id}"]`);
  await expect(item).toContainText('1 error');
  await expect(item).not.toContainText('1 errors');
});

test('a clean run shows no errors', async ({ page }) => {
  await frozenClock(page);
  await page.goto('/?seed=1');
  await playFor(page, 10);
  await endRun(page);
  await expect(page.getByTestId('no-errors')).toBeVisible();
  await expect(page.getByTestId('hardest')).toHaveCount(0);
});
