import { expect, test, type Page } from '@playwright/test';
import {
  card,
  panel,
  peopleButton,
  positionInView,
  waitForBuildings,
} from './panel';
import { drawRarely, startSharing } from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };
const DOWNTOWN_ENSENADA = {
  latitude: 31.8667,
  longitude: -116.5964,
  accuracy: 8,
};
/** Without moving for longer than a new reading accepts an earlier position. */
const STILL_MS = 6000;
const PHONE = { width: 390, height: 844 };

test.use({
  viewport: PHONE,
  permissions: ['geolocation'],
  geolocation: LIBRARY,
});

const locateButton = (page: Page) =>
  page.getByRole('button', { name: '¿Dónde estoy?' });
const ownFigure = (page: Page) => page.getByText('Tú', { exact: true });
const message = (page: Page) => page.locator('#toast-box');

async function openMap(page: Page): Promise<void> {
  await page.goto('/');
  await waitForBuildings(page);
}

async function expectCentered(page: Page): Promise<void> {
  await expect(async () => {
    const box = (await ownFigure(page).boundingBox())!;
    const { y: freeHeight } = (await panel(page).boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - PHONE.width / 2)).toBeLessThan(40);
    expect(Math.abs(box.y + box.height / 2 - freeHeight / 2)).toBeLessThan(120);
  }).toPass({ timeout: 15_000 });
}

test('a visitor without a session sees their own figure in the center', async ({
  page,
}) => {
  await openMap(page);
  await expect(ownFigure(page)).toBeHidden();

  await locateButton(page).click();
  await expect(message(page)).toContainText('Solo tú');
  await expectCentered(page);

  await locateButton(page).click();
  await expect(ownFigure(page)).toBeHidden();
});

test('a reload keeps the own location on until the person turns it off', async ({
  page,
}) => {
  await openMap(page);
  const building = page.locator('#labels-container').getByText('E25 (IIO)');
  const initialView = await positionInView(building);
  await locateButton(page).click();
  await expectCentered(page);

  await page.reload();
  await expect(ownFigure(page)).toBeVisible();
  const view = await positionInView(building);
  expect(Math.abs(view.x - initialView.x)).toBeLessThan(5);
  expect(Math.abs(view.y - initialView.y)).toBeLessThan(5);
  await expect(locateButton(page)).toHaveAttribute('aria-pressed', 'true');

  await locateButton(page).click();
  await expect(ownFigure(page)).toBeHidden();
  await page.reload();
  await waitForBuildings(page);
  await expect(locateButton(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(ownFigure(page)).toBeHidden();
});

test('a person inside a surrounding building appears on it', async ({
  page,
  context,
}) => {
  await context.setGeolocation({
    ...LIBRARY,
    latitude: 31.86349,
    longitude: -116.66697,
  });
  await openMap(page);
  await locateButton(page).click();
  await expectCentered(page);
});

test('the view follows the person until they move it', async ({
  page,
  context,
}) => {
  const walkEast = (degrees: number) =>
    context.setGeolocation({
      ...LIBRARY,
      longitude: LIBRARY.longitude + degrees,
    });
  await openMap(page);
  await locateButton(page).click();
  await expectCentered(page);
  await walkEast(0.0002);
  await page.waitForTimeout(6000);
  await expectCentered(page);

  await page.mouse.move(200, 500);
  await page.mouse.down();
  await page.mouse.move(200, 520, { steps: 4 });
  await page.mouse.up();
  await walkEast(0.0004);
  await page.waitForTimeout(6000);
  const box = (await ownFigure(page).boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - PHONE.width / 2)).toBeGreaterThan(80);
});

test.describe('on a phone on its side', () => {
  test.use({ viewport: { width: 667, height: 350 } });

  test('turning the own location off keeps the place in a long card', async ({
    page,
  }) => {
    await drawRarely(page);
    await page.goto('/?building=b-58');
    await locateButton(page).click();
    await expect(ownFigure(page)).toBeVisible();
    const lastService = card(page).getByText(/titulación de la FIAD$/);
    await expect(lastService).not.toBeInViewport({ ratio: 1 });
    await lastService.scrollIntoViewIfNeeded();
    await locateButton(page).click();
    await expect(ownFigure(page)).toBeHidden();
    await expect(lastService).toBeInViewport({ ratio: 1 });
  });
});

test('the own location does not leave the device', async ({ page }) => {
  await drawRarely(page);
  const sent: string[] = [];
  page.on('request', (request) =>
    sent.push(`${request.url()} ${request.postData() ?? ''}`)
  );
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => sent.push(String(payload)))
  );
  await openMap(page);
  await locateButton(page).click();
  await expect(ownFigure(page)).toBeVisible();
  await page.waitForTimeout(6000);
  // Another page of the site shows what the map saved when it closed
  await page.goto('/privacidad.html');

  expect(sent.length).toBeGreaterThan(0);
  expect(sent.filter((data) => /31\.86|116\.66/.test(data))).toEqual([]);
  const stored = await page.evaluate(() =>
    JSON.stringify([
      { ...localStorage },
      { ...sessionStorage },
      document.cookie,
    ])
  );
  expect(stored).toContain('reload-state');
  expect(stored).not.toMatch(/31\.86|116\.66/);
});

test('a person who denies the permission is told why', async ({
  page,
  context,
}) => {
  await drawRarely(page);
  await context.clearPermissions();
  await openMap(page);
  await locateButton(page).click();
  await expect(message(page)).toContainText('permiso');
  await expect(locateButton(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(ownFigure(page)).toBeHidden();
});

test('a person outside the map appears after arriving', async ({
  page,
  context,
}) => {
  await drawRarely(page);
  await context.setGeolocation(DOWNTOWN_ENSENADA);
  await openMap(page);
  await locateButton(page).click();
  await expect(message(page)).toContainText('fuera del mapa');
  await expect(ownFigure(page)).toBeHidden();

  await context.setGeolocation(LIBRARY);
  await expect(ownFigure(page)).toBeVisible();
});

test('a weak signal does not place the person', async ({ page, context }) => {
  await drawRarely(page);
  await context.setGeolocation({ ...LIBRARY, accuracy: 400 });
  await openMap(page);
  await locateButton(page).click();
  await expect(message(page)).toContainText('señal');
  await expect(ownFigure(page)).toBeHidden();
});

test('a person who shares in Presence is told that others see them', async ({
  page,
}) => {
  await drawRarely(page);
  await openMap(page);
  await startSharing(page);
  await expect(ownFigure(page)).toBeVisible();
  await page.waitForTimeout(STILL_MS);

  await locateButton(page).click();
  await expect(message(page)).toContainText(
    'Cualquier persona con cuenta de la UABC puede verte'
  );
});

test('a person who already sees their own figure can share it in Presence', async ({
  page,
}) => {
  await drawRarely(page);
  await openMap(page);
  await locateButton(page).click();
  await expect(ownFigure(page)).toBeVisible();
  await page.waitForTimeout(STILL_MS);

  await startSharing(page);
  await expect(peopleButton(page)).toHaveText('Personas · 1');
});
