import { expect, test } from '@playwright/test';
import { currentIndex, currentTarget, typeChord } from './helpers';
import { DEFAULT_ROW_SIZE, VIEW_MAX, VISIBLE_ROWS } from '../src/core/session';
import { keymap } from '../src/data/keymap';

test.beforeEach(async ({ page }) => {
  await page.goto('/?seed=1');
});

test('shows three rows of eight neumes with the first highlighted and no errors', async ({ page }) => {
  await expect(page.locator('[data-index]')).toHaveCount(24);
  await expect(page.getByTestId('neume-line')).toHaveCount(VISIBLE_ROWS);
  for (const line of await page.getByTestId('neume-line').all()) {
    await expect(line.locator('[data-index]')).toHaveCount(DEFAULT_ROW_SIZE);
  }
  await expect(page.locator('[data-state="current"]')).toHaveCount(1);
  expect(await currentIndex(page)).toBe(0);
  await expect(page.getByTestId('errors')).toHaveText('0');
});

test('a wrong key shows an error and the highlight stays', async ({ page }) => {
  await page.keyboard.press('KeyH');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await expect(page.getByTestId('attempts')).toHaveText('1');
  await expect(page.locator('[data-state="current"]')).toHaveAttribute('data-error', 'true');
  expect(await currentIndex(page)).toBe(0);
});

test('exactly one key press counts as exactly one attempt', async ({ page }) => {
  await page.keyboard.press('KeyH');
  await expect(page.getByTestId('attempts')).toHaveText('1');
  await page.keyboard.press('KeyH');
  await expect(page.getByTestId('attempts')).toHaveText('2');
});

test('the target trigger without its modifiers is an error', async ({ page }) => {
  // Find the first target that needs a modifier by playing through correctly.
  for (let i = 0; i < VIEW_MAX; i++) {
    const target = await currentTarget(page);
    if (target.modifiers.length > 0) {
      await page.keyboard.press(target.trigger);
      await expect(page.getByTestId('errors')).toHaveText('1');
      expect(await currentIndex(page)).toBe(i);
      return;
    }
    await typeChord(page, target);
  }
  throw new Error('seed 1 has no chord target');
});

test('plain, Shift and modifier chords each advance the highlight', async ({ page }) => {
  const seen = { plain: false, shift: false, modifier: false };
  for (let i = 0; i < VIEW_MAX; i++) {
    const target = await currentTarget(page);
    if (target.modifiers.length === 0) seen.plain = true;
    if (target.modifiers.includes('Shift')) seen.shift = true;
    if (target.modifiers.some((m) => m !== 'Shift')) seen.modifier = true;
    await typeChord(page, target);
    expect(await currentIndex(page)).toBe(i + 1);
  }
  expect(seen).toEqual({ plain: true, shift: true, modifier: true });
  await expect(page.getByTestId('errors')).toHaveText('0');
});

test('without ?debug the glyph reference row is not shown', async ({ page }) => {
  await expect(page.locator('[data-index]')).toHaveCount(VIEW_MAX); // page has loaded
  await expect(page.locator('[data-testid^="glyph-"]')).toHaveCount(0);
});

test('with ?debug the glyph reference row is shown', async ({ page }) => {
  await page.goto('/?seed=1&debug');
  await expect(page.locator('[data-testid^="glyph-"]')).toHaveCount(keymap.length);
});
