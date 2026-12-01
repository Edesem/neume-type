import { expect, test, type Locator, type Page } from '@playwright/test';
import { DEFAULT_ROW_SIZE as ROW, VISIBLE_ROWS } from '../src/core/session';
import { endRun, frozenClock, playFor } from './helpers';

const ACCENT = 'rgb(226, 183, 20)';
const ERROR = 'rgb(202, 71, 84)';
/** The row advance moves the view down by all rows but one. */
const ADVANCE = (VISIBLE_ROWS - 1) * ROW;

const caret = (page: Page) => page.locator('.caret');
const current = (page: Page) => page.locator('[data-state="current"]');
const line = (page: Page, n: number) => page.getByTestId('neume-line').nth(n);
const gone = (page: Page) => page.locator('.neume-gone');
const box = async (el: Locator) => {
  const b = await el.boundingBox();
  if (!b) throw new Error('box: the element is not rendered');
  return b;
};
const opacity = (el: Locator) => el.evaluate((node) => Number(getComputedStyle(node).opacity));
const animationCount = (el: Locator) => el.evaluate((node) => node.getAnimations().length);

/** Stop every animation at its first frame, so a test can look at it. Returns a function that lets them run. */
async function holdAnimations(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 });
  return () => cdp.send('Animation.setPlaybackRate', { playbackRate: 1 });
}

/** How far the caret's left edge, width and bottom edge are from the current neume's, in px. */
async function caretOffset(page: Page) {
  const [c, n] = [await box(caret(page)), await box(current(page))];
  return Math.max(Math.abs(c.x - n.x), Math.abs(c.width - n.width), Math.abs(c.y + c.height - (n.y + n.height)));
}
const expectCaretUnderCurrent = (page: Page) => expect.poll(() => caretOffset(page)).toBeLessThanOrEqual(1);

/** Sideways distance from rest, a fifth of the way through the element's animations, which then finish. */
const sidewaysShift = (el: Locator) =>
  el.evaluate((node) => {
    const animations = node.getAnimations();
    for (const a of animations) {
      a.pause();
      a.currentTime = Number(a.effect!.getComputedTiming().duration) * 0.2;
    }
    const moved = node.getBoundingClientRect().left;
    for (const a of animations) a.finish();
    return moved - node.getBoundingClientRect().left;
  });

/** The caret's opacity `ms` after it last began to wait. Leaves its animations paused there. */
const caretOpacityAt = (page: Page, ms: number) =>
  caret(page).evaluate((node, time) => {
    for (const a of node.getAnimations()) {
      a.pause();
      a.currentTime = time;
    }
    return Number(getComputedStyle(node).opacity);
  }, ms);
/** A time in the dark half of the first blink, and of the one after it. */
const DARK = 1250;
const DARK_AGAIN = 2250;

test.beforeEach(async ({ page }) => {
  await frozenClock(page);
  await page.goto('/?seed=1');
  await page.evaluate(() => document.fonts.ready);
});

test.describe('the caret', () => {
  test('is one accent underline under the current neume, which draws none of its own', async ({ page }) => {
    await expect(caret(page)).toHaveCount(1);
    await expectCaretUnderCurrent(page);
    await expect(caret(page)).toHaveCSS('background-color', ACCENT);
    await expect(caret(page)).toHaveCSS('height', '3px');
    await expect(current(page)).toHaveCSS('border-bottom-color', 'rgba(0, 0, 0, 0)');
  });

  test('glides from the old neume to the new one after a correct key', async ({ page }) => {
    const start = await box(caret(page));
    const release = await holdAnimations(page);
    await playFor(page, 1);
    expect(Math.abs((await box(caret(page))).x - start.x)).toBeLessThanOrEqual(1);
    expect((await box(current(page))).x).toBeGreaterThan(start.x + 20);
    await release();
    await expectCaretUnderCurrent(page);
  });

  test('ends under the current neume after fast typing onto the next row', async ({ page }) => {
    await playFor(page, ROW + 2);
    await expectCaretUnderCurrent(page);
  });

  test('turns the error colour under a missed neume, and back after it is typed', async ({ page }) => {
    await page.keyboard.press('KeyH');
    await expect(caret(page)).toHaveCSS('background-color', ERROR);
    await playFor(page, 1);
    await expect(caret(page)).toHaveCSS('background-color', ACCENT);
  });

  for (const [what, act] of [
    ['a restart', (page: Page) => page.getByTestId('restart').click()],
    ['a drill change', (page: Page) => page.getByTestId('drill-KeyB').click()],
    ['a resize to short rows', (page: Page) => page.setViewportSize({ width: 390, height: 800 })],
    ['a resize that keeps the row size', (page: Page) => page.setViewportSize({ width: 700, height: 800 })],
  ] as const) {
    test(`goes straight to the current neume after ${what}`, async ({ page }) => {
      await playFor(page, 3);
      await expectCaretUnderCurrent(page);
      await holdAnimations(page); // a glide would stay at its start and never arrive
      await act(page);
      await expectCaretUnderCurrent(page);
    });
  }
});

test.describe('the blinking caret', () => {
  test('stays solid for half a second of waiting, then blinks off and on until a key comes', async ({ page }) => {
    for (const [time, opacity] of [[0, 1], [450, 1], [DARK, 0], [1550, 1], [DARK_AGAIN, 0]]) {
      expect(await caretOpacityAt(page, time), `after ${time} ms`).toBe(opacity);
    }
  });

  test('is solid again at a correct key, and the wait starts over', async ({ page }) => {
    expect(await caretOpacityAt(page, DARK)).toBe(0);
    await playFor(page, 1);
    await expect(caret(page)).toHaveCSS('opacity', '1');
    expect(await caretOpacityAt(page, 450)).toBe(1);
    expect(await caretOpacityAt(page, DARK)).toBe(0);
  });

  test('is steady under a missed neume, and blinks again once it is typed', async ({ page }) => {
    await page.keyboard.press('KeyH');
    expect(await caretOpacityAt(page, DARK)).toBe(1);
    await playFor(page, 1);
    expect(await caretOpacityAt(page, DARK)).toBe(0);
  });

  for (const [what, act] of [
    ['a restart', (page: Page) => page.getByTestId('restart').click()],
    ['a drill change', (page: Page) => page.getByTestId('drill-KeyB').click()],
    ['a resize to short rows', (page: Page) => page.setViewportSize({ width: 390, height: 800 })],
  ] as const) {
    test(`still blinks after ${what}`, async ({ page }) => {
      await playFor(page, 3);
      await act(page);
      await expectCaretUnderCurrent(page);
      expect(await caretOpacityAt(page, DARK)).toBe(0);
    });
  }
});

test.describe('the row scroll', () => {
  test('moves the third row up into first place, while the two typed rows scroll off and fade', async ({ page }) => {
    await playFor(page, ADVANCE - 1);
    const first = await box(line(page, 0));
    const third = await box(line(page, VISIBLE_ROWS - 1));
    const typed = (await line(page, 0).textContent())! + (await line(page, 1).textContent())!;
    await expect(gone(page)).toHaveCount(0);

    const release = await holdAnimations(page);
    await playFor(page, 1);
    // The first frame: everything is still where it was.
    expect(Math.abs((await box(line(page, 0))).y - third.y)).toBeLessThanOrEqual(1);
    await expect(gone(page)).toBeVisible();
    await expect(gone(page)).toHaveText(typed);
    expect(Math.abs((await box(gone(page))).y - first.y)).toBeLessThanOrEqual(1);
    expect(await opacity(line(page, 1))).toBeLessThan(0.1);
    expect(await caretOffset(page)).toBeLessThanOrEqual(1); // the caret travels with its row

    await release();
    await expect.poll(async () => Math.abs((await box(line(page, 0))).y - first.y)).toBeLessThanOrEqual(1);
    await expect(gone(page)).toBeHidden();
    await expect.poll(() => opacity(line(page, 1))).toBe(1);
    await expectCaretUnderCurrent(page);
  });

  for (const [what, press] of [
    ['a correct key', (page: Page) => playFor(page, 1)],
    ['a wrong key', (page: Page) => page.keyboard.press('KeyH')],
  ] as const) {
    test(`is over at once when ${what} arrives while the rows still move`, async ({ page }) => {
      await playFor(page, ADVANCE - 1);
      const first = await box(line(page, 0));
      const release = await holdAnimations(page);
      await playFor(page, 1);
      await press(page);
      expect(Math.abs((await box(line(page, 0))).y - first.y)).toBeLessThanOrEqual(1);
      await expect(gone(page)).toBeHidden();
      expect(await opacity(line(page, 1))).toBe(1);
      await release(); // the caret's own glide
      await expectCaretUnderCurrent(page);
    });
  }

  test('the leaving rows are cut off at the top of the grid and never cover the countdown', async ({ page }) => {
    await playFor(page, ADVANCE - 1);
    const slot = page.locator('.countdown-slot');
    const area = await box(slot);
    // Whole pixels only: the grid's top edge can fall inside the slot's last pixel.
    const above = () => page.screenshot({ clip: { ...area, height: Math.floor(area.y + area.height) - area.y } });
    const atRest = await above();
    await holdAnimations(page);
    await playFor(page, 1);
    // Part of the way up, where a leaving row passes the countdown.
    await page.evaluate(() => {
      for (const a of document.getAnimations()) {
        a.pause();
        a.currentTime = 50;
      }
    });
    expect((await box(gone(page))).y).toBeLessThan(area.y);
    expect((await above()).equals(atRest)).toBe(true);
  });

  test('the rows that scrolled off are hidden from screen readers and are not targets', async ({ page }) => {
    await playFor(page, ADVANCE);
    await expect(gone(page)).toHaveAttribute('aria-hidden', 'true');
    await expect(gone(page).locator('[data-index], [data-state]')).toHaveCount(0);
  });

  test('a resize after an advance does not scroll', async ({ page }) => {
    await playFor(page, ADVANCE + 1);
    await expect(gone(page)).toBeHidden();
    await holdAnimations(page);
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(page.locator('.neume-grid')).toHaveAttribute('data-row-size', '4');
    expect(await animationCount(page.locator('.neume-scroll'))).toBe(0);
    await expect(gone(page)).toBeHidden();
    expect(await opacity(line(page, 1))).toBe(1);
  });
});

test.describe('the wrong-key nudge', () => {
  test('shakes the neume and the caret sideways at every wrong key, also on the same neume', async ({ page }) => {
    await holdAnimations(page);
    for (const attempt of [1, 2]) {
      await page.keyboard.press('KeyH');
      expect(await animationCount(current(page)), `wrong key ${attempt}`).toBe(1);
      expect(await animationCount(caret(page)), `wrong key ${attempt}`).toBeGreaterThanOrEqual(1);
      expect(Math.abs(await sidewaysShift(current(page))), `wrong key ${attempt}`).toBeGreaterThanOrEqual(3);
    }
  });

  test('does not follow a correct key or a restart', async ({ page }) => {
    await holdAnimations(page);
    await playFor(page, 1);
    expect(await animationCount(current(page))).toBe(0);
    await page.keyboard.press('KeyH');
    await sidewaysShift(current(page)); // finishes it
    await sidewaysShift(caret(page));
    await page.getByTestId('restart').click();
    await expect(current(page)).toHaveAttribute('data-index', '0');
    expect(await animationCount(current(page))).toBe(0);
  });
});

test('the results rise and fade in when the time is up', async ({ page }) => {
  const release = await holdAnimations(page);
  await playFor(page, 2);
  await endRun(page);
  const results = page.getByTestId('done');
  expect(await opacity(results)).toBeLessThan(0.1);
  const start = await box(results);
  await release();
  await expect.poll(() => opacity(results)).toBe(1);
  await expect.poll(async () => start.y - (await box(results)).y).toBeGreaterThan(4);
});

test.describe('with reduced motion', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
  });

  test('the caret does not blink', async ({ page }) => {
    expect(await caretOpacityAt(page, DARK)).toBe(1);
    await playFor(page, 1);
    expect(await caretOpacityAt(page, DARK)).toBe(1);
  });

  test('the caret goes straight to the next neume', async ({ page }) => {
    await holdAnimations(page);
    await playFor(page, 1);
    await expectCaretUnderCurrent(page);
  });

  test('a row advance fades the new view in without moving it', async ({ page }) => {
    await playFor(page, ADVANCE - 1);
    const first = await box(line(page, 0));
    const release = await holdAnimations(page);
    await playFor(page, 1);
    expect(Math.abs((await box(line(page, 0))).y - first.y)).toBeLessThanOrEqual(1);
    await expect(gone(page)).toBeHidden();
    expect(await opacity(line(page, 0))).toBeLessThan(0.5);
    await release();
    await expect.poll(() => opacity(line(page, 0))).toBe(1);
  });

  test('a wrong key moves nothing and still turns the neume and caret red', async ({ page }) => {
    await holdAnimations(page);
    await page.keyboard.press('KeyH');
    expect(await animationCount(current(page))).toBe(0);
    await expect(current(page)).toHaveCSS('color', ERROR);
    await expect(caret(page)).toHaveCSS('background-color', ERROR);
  });

  test('the results fade in without moving', async ({ page }) => {
    const release = await holdAnimations(page);
    await playFor(page, 2);
    await endRun(page);
    const results = page.getByTestId('done');
    expect(await opacity(results)).toBeLessThan(0.1);
    const start = await box(results);
    await release();
    await expect.poll(() => opacity(results)).toBe(1);
    expect((await box(results)).y).toBe(start.y);
  });
});
