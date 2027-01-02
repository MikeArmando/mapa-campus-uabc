import { expect, test, type Browser, type Page } from '@playwright/test';
import { waitForBuildings } from './panel';
import {
  acceptSharing,
  chooseAccount,
  drawRarely,
  openPresence,
  signIn,
  startSharing,
  stopButton,
} from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };

test.use({ permissions: ['geolocation'], geolocation: LIBRARY });

test.beforeEach(async ({ request }) => {
  test.slow();
  await request.post('/api/dev/simulate', { data: { count: 0 } });
});

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

const panel = (page: Page) => page.locator('#presence-panel-root');
const signInLink = (page: Page) =>
  page.getByRole('link', { name: 'Iniciar sesión con Google' });
const noteOf = (reader: Page, name: string) =>
  reader.getByRole('button', { name: `Leer nota de ${name}` });

async function openMap(page: Page): Promise<void> {
  await drawRarely(page);
  await page.goto('/');
}

async function openReader(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  const reader = await context.newPage();
  await openMap(reader);
  await signIn(reader, 'reader@uabc.edu.mx');
  return reader;
}

async function showNameWithNote(page: Page): Promise<void> {
  await page.getByLabel('Tu nota').fill('Estoy en la biblioteca');
  await page.getByRole('button', { name: 'Publicar nota' }).click();
  await page.getByRole('switch', { name: 'Mostrar mi nombre' }).check();
}

test('a page that missed the change of account does not share as the new one', async ({
  page,
  context,
  browser,
}) => {
  let loseConnection = async (): Promise<void> => {};
  await page.routeWebSocket('**/ws?*', (socket) => {
    const server = socket.connectToServer();
    loseConnection = async () => {
      await server.close();
      await socket.close({ code: 1011 });
    };
  });
  await openMap(page);
  await startSharing(page, 'ana@uabc.edu.mx');
  await showNameWithNote(page);
  const reader = await openReader(browser);
  await expect(noteOf(reader, 'ana')).toBeVisible();

  // Another browser signs in, so that no tab of this one can tell the page
  const other = await browser.newContext();
  const eva = await other.newPage();
  await openMap(eva);
  await signIn(eva, 'eva@uabc.edu.mx');
  await expect(panel(eva)).toContainText('Sesión de eva');
  await context.addCookies(await other.cookies());

  await loseConnection();
  await expect(signInLink(page)).toBeVisible();
  await expect(stopButton(page)).toBeHidden();
  // No later message, such as one about the session
  await expect(page.locator('#toast-box')).toHaveText('Nota publicada.');
  await expect(noteOf(reader, 'ana')).toBeHidden();
  await expect(noteOf(reader, 'eva')).toBeHidden();
  // The page did not take the connection of the new account either
  await expect(panel(eva)).toContainText(/\d+ comparten? su ubicación/);
});

test('signing out in another tab stops sharing until the person accepts again', async ({
  page,
  context,
  browser,
}) => {
  const other = await context.newPage();
  await openMap(other);
  await signIn(other, 'ana@uabc.edu.mx');
  await expect(panel(other)).toContainText('Sesión de ana');

  await openMap(page);
  await openPresence(page);
  await acceptSharing(page);
  await showNameWithNote(page);
  const reader = await openReader(browser);
  await expect(noteOf(reader, 'ana')).toBeVisible();

  await other.getByRole('button', { name: 'Salir' }).click();
  await expect(noteOf(reader, 'ana')).toBeHidden();
  await expect(signInLink(page)).toBeVisible();
  await expect(stopButton(page)).toBeHidden();
  await expect(page.locator('#toast-box')).toHaveText('Nota publicada.');

  await chooseAccount(page, 'ana@uabc.edu.mx');
  await page.getByRole('button', { name: 'Compartir mi ubicación' }).click();
  await expect(
    page.getByRole('checkbox', { name: /acepto compartir/ })
  ).not.toBeChecked();
});

test('signing in with another account leaves the other tabs signed out', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await openMap(other);
  await openPresence(other);
  await expect(signInLink(other)).toBeVisible();

  await openMap(page);
  await startSharing(page, 'ana@uabc.edu.mx');
  await expect(stopButton(page)).toBeVisible();

  await chooseAccount(other, 'eva@uabc.edu.mx');
  await expect(signInLink(page)).toBeVisible();
  await expect(stopButton(page)).toBeHidden();
  await expect(panel(other)).toContainText('Sesión de eva');
  await expect(panel(other)).toContainText(/\d+ comparten? su ubicación/);
});

test('the map opens in a browser where tabs cannot talk to each other', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.BroadcastChannel = class {
      constructor() {
        throw new DOMException('Storage is blocked', 'SecurityError');
      }
    } as unknown as typeof BroadcastChannel;
  });
  await openMap(page);
  await waitForBuildings(page);
  await signIn(page, 'ana@uabc.edu.mx');
  await expect(panel(page)).toContainText('Sesión de ana');
  await page.getByRole('button', { name: 'Salir' }).click();
  await expect(signInLink(page)).toBeVisible();
});

test('opening the map again does not stop the session of the other tabs', async ({
  page,
  context,
}) => {
  await openMap(page);
  await signIn(page, 'ana@uabc.edu.mx');
  await expect(panel(page)).toContainText('Sesión de ana');

  const other = await context.newPage();
  await drawRarely(other);
  await other.goto('/?sign-in=ok');
  await expect(panel(other)).toContainText('Sesión de ana');
  await expect(panel(page)).toContainText('Sesión reemplazada');
  await expect(panel(page)).toContainText('Sesión de ana');
});
