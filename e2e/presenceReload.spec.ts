import { expect, test, type Page } from '@playwright/test';
import { peopleButton, waitForBuildings } from './panel';
import {
  drawRarely,
  openPresence,
  signIn,
  startSharing,
  stopButton,
} from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };
const NOTE = 'Estoy en la biblioteca';

test.use({ permissions: ['geolocation'], geolocation: LIBRARY });

test.beforeEach(async ({ page, request }) => {
  test.slow();
  await request.post('/api/dev/simulate', { data: { count: 0 } });
  await drawRarely(page);
  await page.goto('/');
  await startSharing(page);
});

const showName = (page: Page) =>
  page.getByRole('switch', { name: 'Mostrar mi nombre' });
const note = (page: Page) => page.getByLabel('Tu nota');

async function publishNote(page: Page): Promise<void> {
  await note(page).fill(NOTE);
  await page.getByRole('button', { name: 'Publicar nota' }).click();
}

/** Waits for the moment when sharing would go on. */
async function reloadConnected(page: Page): Promise<void> {
  await page.reload();
  await waitForBuildings(page);
  await expect(peopleButton(page)).toHaveText(/\d/);
  await openPresence(page);
}

test('sharing goes on after reloads with the same name choice and note', async ({
  page,
  browser,
}) => {
  await publishNote(page);
  await showName(page).check();

  const context = await browser.newContext();
  const reader = await context.newPage();
  await drawRarely(reader);
  await reader.goto('/');
  await signIn(reader, 'reader@uabc.edu.mx');
  const figure = reader.getByRole('button', { name: 'Leer nota de ana' });
  await expect(figure).toBeVisible();

  await test.step('the second reload comes before the first one finishes', async () => {
    const session = '**/auth/session';
    await page.route(session, () => {});
    const requested = page.waitForRequest(session);
    await page.reload();
    await requested;
    await expect(figure).toBeHidden();
    await page.unroute(session);
    await page.reload();
  });
  await expect(stopButton(page)).toBeVisible();
  await expect(page.locator('#toast-box')).toBeEmpty();

  await figure.click();
  await expect(reader.locator('#person-card-root article')).toContainText(NOTE);
  await openPresence(page);
  await expect(showName(page)).toBeChecked();
  await expect(note(page)).toHaveValue(NOTE);
  await context.close();
});

test('a person who stopped before the reload stays stopped', async ({
  page,
}) => {
  await publishNote(page);
  await showName(page).check();
  await stopButton(page).click();

  await reloadConnected(page);
  await expect(stopButton(page)).toBeHidden();
  await page.getByRole('button', { name: 'Compartir mi ubicación' }).click();
  await page.getByRole('checkbox', { name: /acepto compartir/ }).check();
  await page.getByRole('button', { name: 'Aceptar y compartir' }).click();
  await expect(note(page)).toHaveValue('');
  await expect(showName(page)).not.toBeChecked();
});

test('a person can stop sharing before the connection returns', async ({
  page,
}) => {
  let isServerDown = true;
  await page.routeWebSocket('**/ws?*', (socket) => {
    if (isServerDown) void socket.close({ code: 1011 });
    else socket.connectToServer();
  });
  await page.reload();
  await stopButton(page).click();

  isServerDown = false;
  await expect(peopleButton(page)).toHaveText(/\d/);
  await expect(stopButton(page)).toBeHidden();
});

test('what a person turns off while the map loads stays off', async ({
  page,
}) => {
  const locate = page.getByRole('button', { name: '¿Dónde estoy?' });
  await locate.click();
  let loadMap = async (): Promise<void> => {};
  await page.route('**/data/campus.geojson', (route) => {
    loadMap = () => route.continue();
  });
  await page.reload({ waitUntil: 'commit' });
  await stopButton(page).click();
  await expect(locate).toHaveAttribute('aria-pressed', 'true');
  await locate.click();

  await loadMap();
  await waitForBuildings(page);
  await expect(stopButton(page)).toBeHidden();
  await expect(locate).toHaveAttribute('aria-pressed', 'false');
});

test('a person who withdrew the permission is told that sharing stopped', async ({
  page,
  context,
}) => {
  // Clearing the permission before the reload could end the sharing too early
  await page.route('**/auth/session', async (route) => {
    await context.clearPermissions();
    await route.continue();
  });
  await page.reload();
  await expect(page.locator('#toast-box')).toContainText('Permiso');
  await expect(stopButton(page)).toBeHidden();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('a message leaves the button to stop uncovered', async ({ page }) => {
    await page.reload();
    await expect(stopButton(page)).toBeVisible();
    await page.getByRole('button', { name: '¿Dónde estoy?' }).click();
    const message = page.locator('#toast-box');
    await expect(message).toBeVisible();
    const button = (await stopButton(page).boundingBox())!;
    const { y } = (await message.boundingBox())!;
    expect(y).toBeGreaterThan(button.y + button.height);
  });
});

test('another account does not go on sharing after a reload', async ({
  page,
  context,
}) => {
  await publishNote(page);
  await context.clearCookies();
  const other = await context.newPage();
  await drawRarely(other);
  await other.goto('/');
  await signIn(other, 'eva@uabc.edu.mx');
  await expect(other.locator('#presence-panel-root')).toContainText(
    'Sesión de eva'
  );
  await other.close();

  await reloadConnected(page);
  await expect(page.locator('#presence-panel-root')).toContainText(
    'Sesión de eva'
  );
  await expect(stopButton(page)).toBeHidden();
  await page.getByRole('button', { name: 'Compartir mi ubicación' }).click();
  await expect(
    page.getByRole('checkbox', { name: /acepto compartir/ })
  ).not.toBeChecked();
});

test('a note deleted by reports does not come back after a reload', async ({
  page,
}) => {
  let deleteNote = (): void => {};
  await page.routeWebSocket('**/ws?*', (socket) => {
    socket.connectToServer();
    deleteNote = () => socket.send(JSON.stringify({ t: 'note-removed' }));
  });
  await page.reload();
  await expect(stopButton(page)).toBeVisible();
  await openPresence(page);
  await publishNote(page);
  deleteNote();
  await expect(note(page)).toHaveValue('');

  await page.reload();
  await expect(stopButton(page)).toBeVisible();
  await openPresence(page);
  await expect(note(page)).toHaveValue('');
});

test('the browser keeps neither the location nor the name while sharing', async ({
  page,
}) => {
  await publishNote(page);
  await showName(page).check();
  // Another page of the site shows what the map saved when it closed
  await page.goto('/privacidad.html');
  const stored = await page.evaluate(() =>
    JSON.stringify([{ ...localStorage }, { ...sessionStorage }])
  );
  expect(stored).toContain(NOTE);
  expect(stored).not.toMatch(/31\.86|116\.66|ana/);
});
