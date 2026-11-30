import { expect, test } from '@playwright/test';
import { drillPool } from '../src/core/drills';
import { DEFAULT_ROW_SIZE, VIEW_MAX, VISIBLE_ROWS } from '../src/core/session';
import { afterRestart, counts, currentTarget, endRun, frozenClock, playFor, typeChord } from './helpers';

/** The first view and one row advance past it. */
const PAST_AN_ADVANCE = VIEW_MAX + (VISIBLE_ROWS - 1) * DEFAULT_ROW_SIZE;

test.beforeEach(async ({ page }) => {
  await frozenClock(page); // long typing here must never run out of time
});

test('V drill: a full run typed with real key events finishes with 0 errors', async ({ page }) => {
  await page.goto('/?seed=1');
  await page.getByTestId('drill-KeyV').click();
  await playFor(page, PAST_AN_ADVANCE, async () => {
    expect((await currentTarget(page)).modifiers).toContain('KeyV');
  });
  await endRun(page);
  expect((await counts(page)).errors).toBe(0);
});

test('T drill: a full run finishes with 0 errors and never shows an unverified entry', async ({ page }) => {
  await page.goto('/?seed=1');
  await page.getByTestId('drill-KeyT').click();
  await playFor(page, PAST_AN_ADVANCE, async () => {
    const target = await currentTarget(page);
    expect(target.modifiers).toContain('KeyT');
    expect(target.status).toBe('verified');
  });
  await endRun(page);
  expect((await counts(page)).errors).toBe(0);
});

test('every drawable V and T shortcut types correctly through real key events', async ({ page }) => {
  test.setTimeout(90_000);
  for (const drill of ['KeyV', 'KeyT']) {
    await page.goto('/?seed=1');
    await page.getByTestId(`drill-${drill}`).click();
    const seen = new Set<string>();
    for (let i = 0; i < 400 && seen.size < drillPool(drill).length; i++) {
      const target = await currentTarget(page);
      seen.add(target.id);
      await typeChord(page, target);
    }
    expect(seen.size).toBe(drillPool(drill).length);
    if (drill === 'KeyT') expect(seen).toContain('fthoraSoftChromaticKeAbove'); // T + M, row 82
    expect((await counts(page)).errors).toBe(0);
  }
});

test('the hint for a T + [ target reads "General Flat fthora: T + ["', async ({ page }) => {
  // Choosing the T drill restarts, so its first target comes from the draw after the load's.
  const seed = Array.from({ length: 5000 }, (_, i) => i + 1).find((s) => afterRestart(s, 'KeyT')[0].id === 'yfesisGenikiAbove')!;
  await page.goto(`/?seed=${seed}`);
  await page.getByTestId('drill-KeyT').click();
  await page.keyboard.press('KeyH'); // a wrong key shows the hint
  await expect(page.getByTestId('hint')).toHaveText('General Flat fthora: T + [');
});
