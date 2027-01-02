import { expect, test } from '@playwright/test';
import { drawRarely, openPresence, startSharing } from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };
const DOWNTOWN_ENSENADA = {
  latitude: 31.8667,
  longitude: -116.5964,
  accuracy: 8,
};

test.use({ permissions: ['geolocation'], geolocation: DOWNTOWN_ENSENADA });

test.beforeEach(({ page }) => drawRarely(page));

test('a person whose location is not sent is told why', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await startSharing(page);
  const panel = page.locator('#presence-panel-root');

  await expect(panel).toContainText(
    'Fuera del campus: tu ubicación no se envía'
  );
  await expect(panel).toContainText(
    'Entra al campus para que aparezca tu figura'
  );

  await context.setGeolocation({ ...LIBRARY, accuracy: 150 });
  await expect(panel).toContainText(
    'Señal GPS débil: tu ubicación no se envía'
  );
  await expect(panel).toContainText('±150 m');

  await context.setGeolocation(LIBRARY);
  await expect(panel).toContainText('Sin tu nombre, ±8 m');
  await expect(panel.getByRole('status')).toHaveText('Señal recuperada');
  await expect(panel.getByRole('status')).toBeEmpty();
});

test('the banner tells when the location is not sent', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await startSharing(page);
  await page.getByRole('button', { name: 'Cerrar Personas' }).click();
  const banner = page.locator('#presence-banner-root');
  await expect(banner).toContainText(
    'Fuera del campus: tu ubicación no se envía'
  );

  await context.setGeolocation(LIBRARY);
  await expect(banner).toContainText('Compartes tu ubicación');
  await expect(banner).not.toContainText('no se envía');
});

test('a person who denies the location is told how to allow it', async ({
  page,
  context,
}) => {
  await context.clearPermissions();
  await page.goto('/');
  await startSharing(page);
  const panel = page.locator('#presence-panel-root');
  await expect(panel.getByRole('status')).toContainText(
    'Activa la ubicación en tu navegador'
  );
  await page.getByRole('button', { name: 'Cerrar Personas' }).click();
  await openPresence(page);
  await expect(
    page.getByRole('button', { name: 'Compartir mi ubicación' })
  ).toBeVisible();
});

test('a person whose browser has no location is told so without a connection', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(Navigator.prototype, 'geolocation');
  });
  await page.routeWebSocket('**/ws?*', (socket) => socket.close());
  await page.goto('/');
  await startSharing(page);
  const panel = page.locator('#presence-panel-root');
  await expect(panel.getByRole('status')).toContainText(
    'Tu navegador no soporta la API de geolocalización.'
  );
  await expect(
    panel.getByRole('button', { name: 'Revocar permiso' })
  ).toBeVisible();
});

test('coming back to the page does not announce a signal that was never lost', async ({
  page,
  context,
}) => {
  await context.setGeolocation(LIBRARY);
  await page.goto('/');
  await startSharing(page);
  const panel = page.locator('#presence-panel-root');
  await expect(panel).toContainText('±8 m');
  const show = (state: DocumentVisibilityState) =>
    page.evaluate((visibility) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: visibility,
      });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);

  await show('hidden');
  // What the person reads on their return, until a new location arrives
  await expect(panel).toContainText('buscando tu ubicación…');
  await expect(panel.getByRole('status')).toBeEmpty({ timeout: 2000 });
  await show('visible');
  await context.setGeolocation({ ...LIBRARY, accuracy: 9 });
  await expect(panel).toContainText('±9 m');
  // Shorter than the time that the announcement stays
  await expect(panel.getByRole('status')).toBeEmpty({ timeout: 2000 });
});

test('the banner says that it is connecting while the server does not answer', async ({
  page,
  context,
}) => {
  await context.setGeolocation(LIBRARY);
  await page.goto('/');
  await startSharing(page);
  await expect(page.locator('#presence-panel-root')).toContainText('±8 m');
  let isServerSlow = true;
  let connect = (): void => {};
  await page.routeWebSocket('**/ws?*', async (socket) => {
    if (isServerSlow) {
      await new Promise<void>((resolve) => {
        connect = resolve;
      });
    }
    socket.connectToServer();
  });
  await page.reload();
  const banner = page.locator('#presence-banner-root');
  await expect(banner).toContainText('Conectando…');
  // Long enough for the location to arrive
  await page.waitForTimeout(1500);
  await expect(banner).toContainText('Conectando…');

  isServerSlow = false;
  connect();
  await expect(banner).toContainText('Compartes tu ubicación');
});
