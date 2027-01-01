import { expect, test } from '@playwright/test';
import { peopleButton } from './panel';
import { drawRarely, signIn, startSharing } from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721 };

test.use({
  permissions: ['geolocation'],
  geolocation: { ...LIBRARY, accuracy: 8 },
});

test.beforeEach(async ({ page, request }) => {
  await drawRarely(page);
  await request.post('/api/dev/simulate', { data: { count: 0 } });
});

test('presence updates keep the keyboard focus', async ({ page, context }) => {
  await page.goto('/');
  await startSharing(page);

  const panel = page.locator('#presence-panel-root');
  const banner = page.locator('#presence-banner-root');
  const count = peopleButton(page);
  await expect(count).toHaveText('Personas · 1');
  await expect(panel).toContainText('±8 m');

  await test.step('in the panel when the count changes', async () => {
    const stop = panel.getByRole('button', { name: 'Detener' });
    await stop.focus();
    await page.request.post('/api/dev/simulate', { data: { count: 5 } });
    await expect(count).toHaveText('Personas · 6');
    await expect(stop).toBeFocused();
  });

  await test.step('in the banner when the accuracy changes', async () => {
    await page.getByRole('button', { name: 'Cerrar Personas' }).click();
    const stop = banner.getByRole('button', { name: 'Detener' });
    await stop.focus();
    await context.setGeolocation({ ...LIBRARY, accuracy: 20 });
    await expect(banner).toContainText('±20 m');
    await expect(stop).toBeFocused();
  });
});

test('a lost connection does not interrupt a note', async ({ page }) => {
  let dropConnection = async (): Promise<void> => {};
  await page.routeWebSocket('**/ws', (socket) => {
    socket.connectToServer();
    dropConnection = () => socket.close({ code: 1011 });
  });
  await page.goto('/');
  await startSharing(page);

  const note = page.getByLabel('Tu nota');
  await note.pressSequentially('Estoy en ');
  await dropConnection();
  await expect(page.locator('#presence-panel-root')).toContainText(
    'Sin conexión'
  );
  await page.keyboard.type('la biblioteca');
  await expect(note).toHaveValue('Estoy en la biblioteca');
});

test('the consent dialog works with the keyboard', async ({ page }) => {
  await page.goto('/');
  await signIn(page);
  const share = page.getByRole('button', { name: 'Compartir ubicación' });
  const dialog = page.getByRole('dialog');
  const hasFocus = () =>
    dialog.evaluate((element) => element.contains(document.activeElement));

  await share.press('Enter');
  await expect(dialog).toBeVisible();
  expect(await hasFocus()).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(share).toBeFocused();

  await share.press('Enter');
  await page.getByRole('checkbox', { name: /acepto compartir/ }).press('Space');
  await page
    .getByRole('button', { name: 'Aceptar y compartir' })
    .press('Enter');
  await expect(page.getByRole('button', { name: 'Detener' })).toBeFocused();
});
