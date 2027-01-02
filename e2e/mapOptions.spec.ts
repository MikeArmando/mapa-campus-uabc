import { expect, test, type Page } from '@playwright/test';
import { card, expectApart, panel, waitForBuildings } from './panel';
import { drawRarely } from './sharing';

test.beforeEach(({ page }) => drawRarely(page));

const toolbar = (page: Page) => page.getByRole('toolbar');
const button = (page: Page, name: string) =>
  toolbar(page).getByRole('button', { name });
const locateButton = (page: Page) => button(page, '¿Dónde estoy?');
const menuButton = (page: Page) => button(page, 'Opciones del mapa');
const toggle = (page: Page, name: string) =>
  toolbar(page).getByRole('switch', { name });
const labelsToggle = (page: Page) => toggle(page, 'Nombres de edificios');
const lightModeToggle = (page: Page) => toggle(page, 'Modo ligero');
const resetButton = (page: Page) => button(page, 'Ver todo el campus');

test('the options stay in a menu, except for the own location', async ({
  page,
}) => {
  await page.goto('/');
  await expect(locateButton(page)).toBeVisible();
  await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(labelsToggle(page)).toBeHidden();
  await expect(lightModeToggle(page)).toBeHidden();
  await expect(resetButton(page)).toBeHidden();

  await menuButton(page).click();
  await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(lightModeToggle(page)).toBeVisible();
  await expect(resetButton(page)).toBeVisible();

  await expect(lightModeToggle(page)).not.toBeChecked();
  await expect(labelsToggle(page)).toBeChecked();
  await labelsToggle(page).click();
  await expect(labelsToggle(page)).not.toBeChecked();
  await expect(page.locator('.campus-label-pill:visible')).toHaveCount(0);
});

test('the menu closes', async ({ page }) => {
  await page.goto('/');
  const closesAfter = async (action: () => Promise<void>) => {
    await menuButton(page).click();
    await expect(resetButton(page)).toBeVisible();
    await action();
    await expect(resetButton(page)).toBeHidden();
    await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'false');
  };

  await test.step('with its own button', () =>
    closesAfter(() => menuButton(page).click()));
  await test.step('with Escape, which returns the focus', async () => {
    await closesAfter(() => page.keyboard.press('Escape'));
    await expect(menuButton(page)).toBeFocused();
  });
  await test.step('after touching the map', () =>
    closesAfter(() => page.mouse.click(700, 300)));
  await test.step('after asking for the whole campus', () =>
    closesAfter(() => resetButton(page).click()));
});

/** The controls, and the credit below them. */
async function expectAtBottomRight(page: Page): Promise<void> {
  const { width, height } = page.viewportSize()!;
  const controls = (await toolbar(page).boundingBox())!;
  const credit = (await page.getByRole('contentinfo').boundingBox())!;
  for (const box of [controls, credit]) {
    expect(box.x + box.width).toBeGreaterThan(width - 20);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  }
  expect(credit.y).toBeGreaterThanOrEqual(controls.y + controls.height);
  expect(credit.y + credit.height).toBeGreaterThan(height - 20);
  expect(credit.y + credit.height).toBeLessThanOrEqual(height);
}

for (const [name, viewport] of Object.entries({
  'a small phone on its side': { width: 667, height: 375 },
  'a screen a little wider than a phone': { width: 569, height: 400 },
  'a phone on its side': { width: 844, height: 390 },
  'a desktop': { width: 1280, height: 720 },
})) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport });

    test('the controls do not cover each other', async ({ page }) => {
      await page.goto('/');
      const attribution = page.getByRole('contentinfo');
      await waitForBuildings(page);
      await expectApart(toolbar(page), attribution);
      await expectApart(toolbar(page), panel(page));
      await expectAtBottomRight(page);

      await page.goto('/?building=b-42');
      await expect(card(page)).toBeVisible();
      await expectApart(toolbar(page), panel(page));
      await expectApart(attribution, panel(page));

      await menuButton(page).click();
      await resetButton(page).click({ trial: true });
      await labelsToggle(page).click({ trial: true });
      await attribution
        .getByRole('link', { name: 'OpenStreetMap' })
        .click({ trial: true });
      await attribution
        .getByRole('link', { name: 'Privacidad' })
        .click({ trial: true });
    });
  });
}
