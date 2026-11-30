import { expect, type Locator, type Page } from '@playwright/test';
import { physicalCode } from '../src/core/chord';
import { DEFAULT_DRILL_ID, drillPool } from '../src/core/drills';
import { seededRandom } from '../src/core/random';
import { sampleTargets, VIEW_MAX, VISIBLE_ROWS, type RowSize } from '../src/core/session';
import { keymap, type KeymapEntry } from '../src/data/keymap';

/** The first `count` targets of a run on the default drill: what the app draws on load, and after. */
export function targetsFor(seed: number, count: number = VIEW_MAX): KeymapEntry[] {
  return sampleTargets(seededRandom(seed), drillPool(DEFAULT_DRILL_ID), count);
}

/**
 * The first targets after one restart straight after load (a settings toggle, say), on `drillId`.
 * The load drew `VIEW_MAX` targets from the same stream, one random number each.
 */
export function afterRestart(seed: number, drillId: string = DEFAULT_DRILL_ID): KeymapEntry[] {
  const random = seededRandom(seed);
  sampleTargets(random, drillPool(DEFAULT_DRILL_ID), VIEW_MAX);
  return sampleTargets(random, drillPool(drillId), VIEW_MAX);
}

/** First seed whose first `VIEW_MAX` targets satisfy the predicate. The app draws with the same function. */
export function findSeed(predicate: (targets: KeymapEntry[]) => boolean): number {
  for (let seed = 1; seed < 100000; seed++) {
    if (predicate(targetsFor(seed))) return seed;
  }
  throw new Error('no seed found');
}

export async function currentTarget(page: Page): Promise<KeymapEntry> {
  const id = await page.locator('[data-state="current"]').getAttribute('data-neume-id');
  const entry = keymap.find((e) => e.id === id);
  if (!entry) throw new Error(`unknown target ${id}`);
  return entry;
}

export const currentIndex = async (page: Page) =>
  Number(await page.locator('[data-state="current"]').getAttribute('data-index'));

export async function typeChord(page: Page, entry: KeymapEntry) {
  for (const m of entry.modifiers) await page.keyboard.down(physicalCode(m));
  await page.keyboard.down(entry.trigger);
  await page.keyboard.up(entry.trigger);
  for (const m of [...entry.modifiers].reverse()) await page.keyboard.up(physicalCode(m));
}

/** Type the current target correctly until the highlight reaches `index`. */
export async function advanceTo(page: Page, index: number) {
  while ((await currentIndex(page)) < index) await typeChord(page, await currentTarget(page));
}

/** Type `n` neumes correctly. `beforeEach` runs before each one, with its position (0 to n - 1). */
export async function playFor(page: Page, n: number, beforeEach?: (index: number) => Promise<unknown>) {
  for (let i = 0; i < n; i++) {
    await beforeEach?.(i);
    await typeChord(page, await currentTarget(page));
  }
}

/**
 * Give the page a clock that moves only when the test moves it, so no run can time out by itself.
 * Call before `goto`.
 */
export async function frozenClock(page: Page) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
}

/** Let the running test's time run out and expect the results. Needs `frozenClock`. */
export async function endRun(page: Page) {
  const pressed = page.locator('[data-testid^="time-"][aria-pressed="true"]');
  const seconds = Number((await pressed.getAttribute('data-testid'))?.replace('time-', ''));
  if (!Number.isInteger(seconds) || seconds <= 0) throw new Error(`endRun: no chosen time, got ${seconds}`);
  await page.clock.runFor(seconds * 1000 + 100);
  await expect(page.getByTestId('done')).toBeVisible();
}

export const glyphText = (entry: KeymapEntry) => String.fromCodePoint(...entry.codePoints);

/**
 * Expect the grid to show `VISIBLE_ROWS` rows of `rowSize` neumes, starting at index `first` of the
 * run drawn from `seed` on the default drill: the indexes and the glyphs, row by row.
 */
export async function expectGrid(page: Page, seed: number, first: number, rowSize: RowSize) {
  const lines = page.getByTestId('neume-line');
  await expect(lines).toHaveCount(VISIBLE_ROWS);
  await expect(page.locator('[data-index]')).toHaveCount(VISIBLE_ROWS * rowSize);
  const targets = targetsFor(seed, first + VISIBLE_ROWS * rowSize);
  for (let line = 0; line < VISIBLE_ROWS; line++) {
    const from = first + line * rowSize;
    await expect
      .poll(() =>
        lines.nth(line).locator('.neume').evaluateAll((cells) =>
          cells.map((c) => [Number((c as HTMLElement).dataset.index), c.textContent]),
        ),
      )
      .toEqual(targets.slice(from, from + rowSize).map((e, n) => [from + n, glyphText(e)]));
  }
}

/** Contrast ratio of each matched element's text against the page background. Waits for a match. */
export async function contrastRatios(elements: Locator): Promise<{ text: string | null; ratio: number }[]> {
  await elements.first().waitFor(); // evaluateAll does not wait, and would pass on no elements
  const ratios = await elements.evaluateAll((els) => {
    const lum = (rgb: string) => {
      const [r, g, b] = rgb.match(/[\d.]+/g)!.slice(0, 3).map((v) => {
        const c = Number(v) / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const bg = lum(getComputedStyle(document.body).backgroundColor);
    return els.map((el) => {
      const l = lum(getComputedStyle(el).color);
      return { text: el.textContent, ratio: (Math.max(l, bg) + 0.05) / (Math.min(l, bg) + 0.05) };
    });
  });
  return ratios;
}

export const counts = async (page: Page) => ({
  attempts: Number(await page.getByTestId('attempts').textContent()),
  errors: Number(await page.getByTestId('errors').textContent()),
});
