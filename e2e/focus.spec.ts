import { expect, test, type Page } from '@playwright/test';
import { endRun, frozenClock, playFor } from './helpers';

/** What focus mode puts away, and what it leaves. */
const away = (page: Page) => [
  page.locator('.settings'),
  page.getByTestId('intro'),
  page.getByTestId('reset-progress'),
  page.getByRole('contentinfo'),
];
const kept = (page: Page) => [
  page.getByRole('button', { name: 'neumetype' }),
  page.getByTestId('countdown'),
  page.getByTestId('neume-grid'),
  page.getByTestId('restart'),
];

async function expectFaded(page: Page) {
  for (const el of away(page)) await expect(el).toHaveCSS('opacity', '0');
}
async function expectShown(page: Page) {
  for (const el of away(page)) await expect(el).toHaveCSS('opacity', '1');
}

test.beforeEach(async ({ page }) => {
  await frozenClock(page);
  await page.goto('/?seed=1');
});

test('the first key fades the settings, instruction, reset button and footer, and nothing else', async ({ page }) => {
  await expectShown(page);
  await playFor(page, 1);
  await expectFaded(page);
  for (const el of kept(page)) await expect(el).toHaveCSS('opacity', '1');
});

test('a wrong key also fades them, and the hint stays', async ({ page }) => {
  await page.keyboard.press('KeyH');
  await expectFaded(page);
  await expect(page.getByTestId('hint')).toHaveCSS('opacity', '1');
});

test('fading moves nothing', async ({ page }) => {
  await page.evaluate(() => document.fonts.ready);
  const before = await page.getByTestId('neume-grid').boundingBox();
  await playFor(page, 1);
  await expectFaded(page);
  expect(await page.getByTestId('neume-grid').boundingBox()).toEqual(before);
});

test('moving the mouse brings them back, and the next key fades them again', async ({ page }) => {
  await playFor(page, 1);
  await expectFaded(page);
  await page.mouse.move(200, 200);
  await expectShown(page);
  await playFor(page, 1);
  await expectFaded(page);
});

test('they come back when the time is up', async ({ page }) => {
  await playFor(page, 2);
  await expectFaded(page);
  await endRun(page);
  await expect(page.getByTestId('reset-progress')).toHaveCSS('opacity', '1');
  await expect(page.locator('.settings')).toHaveCSS('opacity', '1');
  await expect(page.getByRole('contentinfo')).toHaveCSS('opacity', '1');
});

test('they come back on a restart', async ({ page }) => {
  await playFor(page, 2);
  await expectFaded(page);
  await page.getByTestId('restart').click();
  await expectShown(page);
});

test('a faded setting still takes a click, which restarts and shows everything again', async ({ page }) => {
  await playFor(page, 1);
  await expect(page.locator('.settings')).toHaveCSS('opacity', '0');
  await page.getByTestId('time-15').click();
  await expect(page.getByTestId('time-15')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('countdown')).toHaveCount(0);
  await expectShown(page);
});

test('keyboard focus on a faded control shows it', async ({ page }) => {
  await playFor(page, 1);
  await expect(page.locator('.settings')).toHaveCSS('opacity', '0');
  await page.keyboard.press('Tab'); // the title
  await page.keyboard.press('Tab'); // the first setting
  await expect(page.getByTestId('drill-all')).toBeFocused();
  await expect(page.locator('.settings')).toHaveCSS('opacity', '1');
});
