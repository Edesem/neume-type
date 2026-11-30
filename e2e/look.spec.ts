import { expect, test } from '@playwright/test';
import { drillPool, drills } from '../src/core/drills';
import { DURATION_OPTIONS, VISIBLE_ROWS } from '../src/core/session';
import { keymap } from '../src/data/keymap';
import { advanceTo, glyphText } from './helpers';

test('no glyph clips at the chosen size', async ({ page }) => {
  await page.goto('/?debug');
  await page.evaluate(() => document.fonts.ready);
  const clipped = await page.evaluate(() => {
    const out: string[] = [];
    const canvas = document.createElement('canvas').getContext('2d')!;
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid^="glyph-"]')) {
      const cs = getComputedStyle(el);
      canvas.font = `${cs.fontSize} Neanes`;
      const m = canvas.measureText(el.textContent ?? '');
      const box = el.getBoundingClientRect();
      const pad = (p: string) => parseFloat(cs.getPropertyValue(p));
      // Content box (excluding border) the glyph may use, baseline measured from the text's own metrics.
      const inkHeight = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
      const inkWidth = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
      const availH = box.height - pad('padding-top') - pad('padding-bottom') - pad('border-bottom-width');
      const availW = box.width - pad('padding-left') - pad('padding-right');
      // 1px tolerance for rounding; ink must fit inside the element, and inside the viewport width.
      if (inkHeight > availH + 1 || inkWidth > availW + 1 || box.right > window.innerWidth) {
        out.push(`${el.dataset.testid}: ink ${inkWidth.toFixed(1)}x${inkHeight.toFixed(1)} avail ${availW.toFixed(1)}x${availH.toFixed(1)}`);
      }
    }
    return out;
  });
  expect(clipped).toEqual([]);
});

test('done neumes are near-white, untyped are dim, stats text keeps its grey', async ({ page }) => {
  await page.goto('/?seed=1');
  await advanceTo(page, 1);
  const colour = (selector: string) =>
    page.locator(selector).first().evaluate((el) => getComputedStyle(el).color);
  expect(await colour('.neume[data-state="done"]')).toBe('rgb(242, 241, 234)');
  expect(await colour('.neume[data-state="todo"]')).toBe('rgb(74, 76, 80)');
  const stats = page.locator('p', { has: page.getByTestId('errors') });
  expect(await stats.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(100, 102, 105)');
});

test('each setting has its own box, above the neumes, and the row of settings has no background', async ({ page }) => {
  await page.goto('/?seed=1');
  const bg = (el: Element) => getComputedStyle(el).backgroundColor;
  const clear = 'rgba(0, 0, 0, 0)';
  expect(await page.locator('.settings').evaluate(bg)).toBe(clear);

  const boxes = page.locator('.setting-box');
  await expect(boxes).toHaveCount(4);
  // Drill, time, shortcuts and repeats, one to a box.
  for (const [n, id] of ['drill-all', 'time-30', 'show-shortcuts', 'repeats'].entries()) {
    await expect(boxes.nth(n).getByTestId(id)).toBeVisible();
  }
  const pageBg = await page.locator('body').evaluate(bg);
  for (const box of await boxes.all()) {
    expect([pageBg, clear]).not.toContain(await box.evaluate(bg));
  }

  // At this width they sit side by side with space between them.
  const rects = await boxes.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON() as DOMRect));
  for (let i = 1; i < rects.length; i++) {
    expect(rects[i].top).toBe(rects[0].top);
    expect(rects[i].left - rects[i - 1].right).toBeGreaterThanOrEqual(8);
  }
  const gridBox = (await page.getByTestId('neume-grid').boundingBox())!;
  expect(rects[0].bottom).toBeLessThanOrEqual(gridBox.y);
});

test('no setting has a title: the boxes show only their buttons', async ({ page }) => {
  await page.goto('/?seed=1');
  const buttons = [...drills().map((d) => d.label), ...DURATION_OPTIONS.map(String), 'shortcuts', 'repeats'];
  await expect(page.locator('.settings button')).toHaveText(buttons);
  const text = await page.locator('.settings').evaluate((el) => el.textContent);
  expect(text).toBe(buttons.join(''));
});

const MUTED = 'rgb(100, 102, 105)';
const ACCENT = 'rgb(226, 183, 20)';
const BRIGHT = 'rgb(209, 208, 197)';

test('the shortcuts button starts grey and is yellow while shortcuts are on', async ({ page }) => {
  await page.goto('/?seed=1');
  const button = page.getByRole('button', { name: 'shortcuts', exact: true });
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(button).toHaveCSS('color', MUTED);
  await button.click();
  await expect(button).toHaveCSS('color', ACCENT); // yellow at once, with the pointer still on it
  await expect(page.getByTestId('hint')).toBeVisible();
  await button.click();
  await page.mouse.move(0, 0);
  await expect(button).toHaveCSS('color', MUTED);
  await expect(page.getByTestId('hint')).toHaveCount(0);
});

test('the repeats button starts yellow, and is grey once repeats are turned off', async ({ page }) => {
  await page.goto('/?seed=1');
  const button = page.getByRole('button', { name: 'repeats', exact: true });
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await expect(button).toHaveCSS('color', ACCENT);
  await expect(button).toHaveAttribute('title', 'The same neume can come twice in a row');
  await button.click();
  await page.mouse.move(0, 0);
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  await expect(button).toHaveCSS('color', MUTED);
});

test('hovering an unselected option brightens its text and adds no background', async ({ page }) => {
  await page.goto('/?seed=1');
  const button = page.getByTestId('time-15');
  await expect(button).toHaveCSS('color', MUTED);
  await button.hover();
  await expect(button).toHaveCSS('color', BRIGHT);
  await expect(button).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
});

test('the errors and attempts line is hidden by default and shown with ?debug', async ({ page }) => {
  await page.goto('/?seed=1');
  await expect(page.locator('.stats')).toBeHidden();
  await page.goto('/?debug');
  await expect(page.locator('.stats')).toBeVisible();
});

// The most a glyph grows to, by neumes per row: 3rem and 2.5rem.
const MAX_GLYPH_PX = { 8: 48, 4: 40 } as const;

// 576px is 36rem, the widest screen with rows of 4.
for (const [width, rowSize] of [[1280, 8], [780, 8], [600, 8], [577, 8], [576, 4], [390, 4], [320, 4]] as const) {
  test(`at ${width}px every drill fits three rows of ${rowSize}, sized to its own widest neume, with no glyph clipped and no sideways scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/?seed=1');
    await page.evaluate(() => document.fonts.ready);
    // The drills' pools together are the whole keymap, so every entry is checked below.
    expect(new Set(drills().flatMap((d) => drillPool(d.id).map((e) => e.id))).size).toBe(keymap.length);

    // One page throughout, so each drill is also checked as a switch from the one before it.
    for (const { id: drill } of drills()) {
      await page.getByTestId(`drill-${drill}`).click();
      await expect(page.getByTestId(`drill-${drill}`)).toHaveAttribute('aria-pressed', 'true');

      await expect(page.getByTestId('neume-line')).toHaveCount(VISIBLE_ROWS);
      const tops = await page.getByTestId('neume-line').evaluateAll((lines) =>
        lines.map((line) => [...line.querySelectorAll('.neume')].map((c) => Math.round(c.getBoundingClientRect().top))),
      );
      for (const row of tops) {
        expect(row, drill).toHaveLength(rowSize);
        expect(new Set(row).size, drill).toBe(1);
      }
      expect(new Set(tops.map((row) => row[0])).size, drill).toBe(VISIBLE_ROWS);

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, drill).toBeLessThanOrEqual(0);
      const grid = (await page.getByTestId('neume-grid').boundingBox())!;
      expect(grid.x + grid.width, drill).toBeLessThanOrEqual(width);
      const rightmost = await page.locator('.neume-grid .neume').evaluateAll((cells) =>
        Math.max(...cells.map((c) => c.getBoundingClientRect().right)),
      );
      expect(rightmost, drill).toBeLessThanOrEqual(grid.x + grid.width + 0.5);

      // Every entry of this drill, drawn as its grid would draw it, stays inside the narrowest cell.
      const { clipped, fontSize, widestEm, gap } = await page.evaluate((entries) => {
        const cells = [...document.querySelectorAll<HTMLElement>('.neume-grid .neume')];
        const cs = getComputedStyle(cells[0]);
        const px = (p: string) => parseFloat(cs.getPropertyValue(p));
        const narrowest = Math.min(...cells.map((c) => c.getBoundingClientRect().width));
        const availW = narrowest - px('padding-left') - px('padding-right');
        const availH =
          cells[0].getBoundingClientRect().height - px('padding-top') - px('padding-bottom') - px('border-bottom-width');
        const canvas = document.createElement('canvas').getContext('2d')!;
        canvas.font = `${cs.fontSize} Neanes`;
        const clipped = entries.flatMap(({ id, text }) => {
          const m = canvas.measureText(text);
          // Centred text; text wider than its box starts at the left edge instead.
          const start = m.width <= availW ? (availW - m.width) / 2 : 0;
          const left = start - m.actualBoundingBoxLeft;
          const right = start + m.actualBoundingBoxRight;
          const height = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
          return left < -0.5 || right > availW + 0.5 || height > availH + 0.5
            ? [`${id}: ink ${left.toFixed(1)}..${right.toFixed(1)} x ${height.toFixed(1)} in ${availW.toFixed(1)} x ${availH.toFixed(1)}`]
            : [];
        });
        canvas.font = '1000px Neanes';
        // The width in em that centred text needs: its advance, plus twice any ink reaching past a side.
        const needed = entries.map(({ text }) => {
          const m = canvas.measureText(text);
          return (m.width + 2 * Math.max(0, m.actualBoundingBoxLeft, m.actualBoundingBoxRight - m.width)) / 1000;
        });
        return {
          clipped,
          fontSize: px('font-size'),
          widestEm: Math.max(...needed),
          gap: parseFloat(getComputedStyle(cells[0].parentElement!).columnGap),
        };
      }, drillPool(drill).map((e) => ({ id: e.id, text: glyphText(e) })));
      // Soft, so that one run reports every drill that fails.
      const about = `${drill}, widest ${widestEm.toFixed(4)}em`;
      expect.soft(clipped, about).toEqual([]);

      // As large as the drill's widest entry allows, up to the maximum. The glyph never needs more
      // than the cell, and gives up no more than 1px of it (and 1% for a rounded-up factor).
      const cell = (grid.width - (rowSize - 1) * gap) / rowSize;
      const max = MAX_GLYPH_PX[rowSize];
      expect.soft(fontSize, about).toBeLessThanOrEqual(Math.min(max, cell / widestEm) + 0.05);
      expect.soft(fontSize, about).toBeGreaterThanOrEqual(Math.min(max, (cell - 1) / widestEm) * 0.99);
    }
  });
}
