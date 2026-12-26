import { expect, test, type Locator, type Page } from '@playwright/test';

const toolbar = (page: Page) => page.getByRole('toolbar');
const button = (page: Page, name: string) =>
  toolbar(page).getByRole('button', { name });
const locateButton = (page: Page) => button(page, '¿Dónde estoy?');
const menuButton = (page: Page) => button(page, 'Opciones del mapa');
const labelsToggle = (page: Page) => button(page, 'Etiquetas');
const lightModeToggle = (page: Page) => button(page, 'Modo ligero');
const resetButton = (page: Page) => button(page, 'Restablecer cámara');
const card = (page: Page) =>
  page.getByRole('article', { name: /^Detalles de/ });

async function expectApart(a: Locator, b: Locator): Promise<void> {
  await expect(async () => {
    const [boxA, boxB] = [(await a.boundingBox())!, (await b.boundingBox())!];
    const isApart =
      boxA.x + boxA.width <= boxB.x ||
      boxB.x + boxB.width <= boxA.x ||
      boxA.y + boxA.height <= boxB.y ||
      boxB.y + boxB.height <= boxA.y;
    expect(isApart).toBe(true);
  }).toPass({ timeout: 15_000 });
}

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

  await expect(labelsToggle(page)).toHaveAttribute('aria-pressed', 'true');
  await labelsToggle(page).click();
  await expect(labelsToggle(page)).toHaveAttribute('aria-pressed', 'false');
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
  await test.step('after resetting the camera', () =>
    closesAfter(() => resetButton(page).click()));
});

for (const [name, viewport] of Object.entries({
  'a small phone': { width: 320, height: 568 },
  'a phone': { width: 390, height: 844 },
  'a small phone on its side': { width: 667, height: 375 },
  'a phone on its side': { width: 844, height: 390 },
  'a desktop': { width: 1280, height: 720 },
})) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport });

    test('the controls do not cover each other', async ({ page }) => {
      await page.goto('/');
      const attribution = page.getByRole('contentinfo');
      const panel = page.locator('#control-drawer');
      await expect(panel).toBeVisible();
      await expectApart(toolbar(page), attribution);
      await expectApart(toolbar(page), panel);

      await page.goto('/?building=b-42');
      await expect(card(page)).toBeVisible();
      await expectApart(toolbar(page), card(page));
      await expectApart(attribution, card(page));

      await menuButton(page).click();
      await resetButton(page).click({ trial: true });
      await labelsToggle(page).click({ trial: true });
      await attribution
        .getByRole('link', { name: 'OpenStreetMap' })
        .click({ trial: true });
      await attribution
        .getByRole('link', { name: 'Aviso de privacidad' })
        .click({ trial: true });
    });
  });
}
