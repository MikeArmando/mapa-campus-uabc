import { expect, test, type Page } from '@playwright/test';
import { peopleButton } from './panel';
import { drawRarely, signIn, startSharing } from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };
const PLAZA = { latitude: 31.8643, longitude: -116.6675, accuracy: 8 };
const HOME = { latitude: 31.8667, longitude: -116.5964, accuracy: 8 };

const seenAna = (page: Page) => page.getByRole('button', { name: 'Ver a ana' });

let author: Page;

test.beforeEach(async ({ browser, request }) => {
  test.slow();
  await request.post('/api/dev/simulate', { data: { count: 0 } });
  const context = await browser.newContext({
    permissions: ['geolocation'],
    geolocation: LIBRARY,
  });
  author = await context.newPage();
  await drawRarely(author);
  await author.goto('/');
  await startSharing(author);
  await author.getByRole('switch', { name: 'Mostrar mi nombre' }).click();
  await expect(author.locator('#presence-panel-root')).toContainText(
    'Con tu nombre'
  );
});

test.afterEach(async () => {
  await author.context().close();
});

for (const [place, geolocation] of [
  ['outside the campus', HOME],
  ['inside the campus without sharing', PLAZA],
] as const) {
  test(`a person ${place} sees who shares and is not seen`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      permissions: ['geolocation'],
      geolocation,
    });
    const viewer = await context.newPage();
    await drawRarely(viewer);
    await viewer.goto('/');
    await expect(seenAna(viewer)).toBeHidden();

    await signIn(viewer, 'viewer@uabc.edu.mx');
    await expect(seenAna(viewer)).toBeVisible();
    for (const page of [viewer, author]) {
      await expect(peopleButton(page)).toHaveText('Personas · 1');
    }
    await expect(viewer.locator('#presence-panel-root')).toContainText(
      '1 comparte su ubicación'
    );

    await viewer.getByRole('button', { name: 'Salir' }).click();
    await expect(seenAna(viewer)).toBeHidden();
    await context.close();
  });
}

test('nobody stays on the map while the connection is lost', async ({
  page,
}) => {
  await drawRarely(page);
  let dropConnection = async (): Promise<void> => {};
  let isServerDown = false;
  await page.routeWebSocket('**/ws?*', (socket) => {
    if (isServerDown) return;
    socket.connectToServer();
    dropConnection = () => socket.close({ code: 1011 });
  });
  await page.goto('/');
  await signIn(page, 'viewer@uabc.edu.mx');
  await expect(seenAna(page)).toBeVisible();

  isServerDown = true;
  await dropConnection();
  await expect(seenAna(page)).toBeHidden();
});
