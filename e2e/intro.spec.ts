import { expect, test, type Page } from '@playwright/test';
import { advanceTo, contrastRatios, endRun, frozenClock, playFor } from './helpers';

/** A whole run: some neumes, then the time runs out. */
async function fullRun(page: Page) {
  await playFor(page, 10);
  await endRun(page);
}

test('a first visit explains how to type, above the neumes', async ({ page }) => {
  await page.goto('/?seed=1');
  const intro = page.getByTestId('intro');
  await expect(intro).toHaveText(
    'Type each neume with its Neanes shortcut, using US key positions. For S + L, hold S and press L. ' +
      'A wrong key shows the answer. You need a physical keyboard.',
  );
  const introBox = (await intro.boundingBox())!;
  const gridBox = (await page.getByTestId('neume-grid').boundingBox())!;
  expect(introBox.y + introBox.height).toBeLessThanOrEqual(gridBox.y);
});

test('the example shortcut in the instruction never wraps apart', async ({ page }) => {
  await page.goto('/?seed=1');
  expect(await page.getByTestId('intro').textContent()).toContain('S\u00a0+\u00a0L');
});

test('the instruction stays through an unfinished run and a reload', async ({ page }) => {
  await page.goto('/?seed=1');
  await advanceTo(page, 2);
  await expect(page.getByTestId('intro')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('intro')).toBeVisible();
});

test('the instruction is gone after a finished run, including after restart and reload', async ({ page }) => {
  await frozenClock(page);
  await page.goto('/?seed=1');
  await fullRun(page);
  await expect(page.getByTestId('intro')).toHaveCount(0);
  await page.getByTestId('restart').click();
  await expect(page.getByTestId('neume-grid')).toBeVisible();
  await expect(page.getByTestId('intro')).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId('neume-grid')).toBeVisible();
  await expect(page.getByTestId('intro')).toHaveCount(0);
});

test('resetting saved progress brings the instruction back', async ({ page }) => {
  page.on('dialog', (d) => void d.accept());
  await frozenClock(page);
  await page.goto('/?seed=1');
  await fullRun(page);
  await page.getByTestId('reset-progress').click();
  await expect(page.getByTestId('intro')).toBeVisible();
});

test('the footer credits Neanes and Monkeytype and links to both licences and to feedback, in new tabs', async ({ page }) => {
  await page.goto('/?seed=1');
  const footer = page.getByRole('contentinfo');
  const links = [
    ['Neanes', 'https://github.com/neanes/neanes'],
    ['Font licence (OFL 1.1)', '/fonts/OFL.txt'],
    ['Lexend Deca licence (OFL 1.1)', '/fonts/OFL-LexendDeca.txt'],
    ['Monkeytype', 'https://monkeytype.com'],
    ['Send feedback', 'https://github.com/Edesem/neume-type/issues'],
  ];
  await expect(footer.getByRole('link')).toHaveCount(links.length);
  for (const [name, href] of links) {
    const link = footer.getByRole('link', { name, exact: true });
    await expect(link).toHaveAttribute('href', href);
    await expect(link).toHaveAttribute('target', '_blank'); // leaving the page would lose a run
    await expect(link).toHaveAttribute('rel', 'noreferrer');
  }
});

test('the footer licence link serves the font licence', async ({ page, request }) => {
  await page.goto('/?seed=1');
  const href = await page.getByRole('link', { name: 'Font licence (OFL 1.1)' }).getAttribute('href');
  const response = await request.get(href!);
  expect(await response.text()).toContain('SIL OPEN FONT LICENSE');
});

test('the Lexend Deca licence link serves that font licence', async ({ page, request }) => {
  await page.goto('/?seed=1');
  const href = await page.getByRole('link', { name: 'Lexend Deca licence (OFL 1.1)' }).getAttribute('href');
  const text = await (await request.get(href!)).text();
  expect(text).toContain('SIL OPEN FONT LICENSE');
  expect(text).toContain('The Lexend Project Authors');
});

test('the footer says the app is inspired by Monkeytype', async ({ page }) => {
  await page.goto('/?seed=1');
  await expect(page.getByRole('contentinfo')).toContainText('Inspired by Monkeytype');
});

test('the footer stays on the results screen', async ({ page }) => {
  await frozenClock(page);
  await page.goto('/?seed=1');
  await fullRun(page);
  await expect(page.getByRole('contentinfo')).toBeVisible();
});

test('the instruction and footer have at least 4.5:1 contrast', async ({ page }) => {
  await page.goto('/?seed=1');
  const ratios = await contrastRatios(page.locator('.intro, .footer, .footer a'));
  expect(ratios).toHaveLength(7); // the instruction, the footer and its five links
  for (const r of ratios) expect(r.ratio, r.text ?? '').toBeGreaterThanOrEqual(4.5);
});

test('on a phone the instruction and footer fit without sideways scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/?seed=1');
  await expect(page.getByTestId('intro')).toBeVisible();
  await expect(page.getByRole('contentinfo')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
