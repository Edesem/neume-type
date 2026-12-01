import { expect, test, type Page } from '@playwright/test';
import { findSeed, typeChord, currentTarget, endRun, frozenClock, playFor } from '../e2e/helpers';

/** Load a fresh page with no saved settings, so one shot's choices never leak into the next. */
async function freshPage(page: Page, url: string) {
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
}

/** A screenshot with every animation finished, so no shot catches one half way. */
const shot = (page: Page, path: string) => page.screenshot({ path, animations: 'disabled' });

test('screenshots: test, hint, results, practice, quality, phone', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 900 });
  await frozenClock(page); // the countdown in each shot is then always the same
  const seed = findSeed((t) => t[3].id !== 'ison');
  await page.goto(`/?seed=${seed}`);
  await page.evaluate(() => document.fonts.ready);
  for (let i = 0; i < 3; i++) await typeChord(page, await currentTarget(page));
  await page.clock.runFor(4000);
  await expect(page.getByTestId('countdown')).toHaveText('26');
  await shot(page, 'docs/screenshots/test.png');
  await page.keyboard.press('KeyJ');
  await expect(page.getByTestId('hint')).toBeVisible();
  await shot(page, 'docs/screenshots/hint.png');
  await playFor(page, 17);
  await endRun(page);
  await shot(page, 'docs/screenshots/results.png');
  await freshPage(page, `/?seed=${seed}`);
  await page.getByTestId('show-shortcuts').click();
  await expect(page.getByTestId('hint')).toBeVisible();
  await shot(page, 'docs/screenshots/practice.png');
  await freshPage(page, `/?seed=${seed}`);
  await page.getByTestId('drill-KeyV').click();
  await shot(page, 'docs/screenshots/quality.png');
  await page.setViewportSize({ width: 390, height: 800 });
  await freshPage(page, `/?seed=${seed}`);
  await playFor(page, 3);
  await expect(page.getByTestId('countdown')).toBeVisible();
  await shot(page, 'docs/screenshots/phone.png');
});
