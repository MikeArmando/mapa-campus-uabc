import { expect, test, type Page } from '@playwright/test';
import { peopleButton, waitForBuildings } from './panel';
import { drawRarely, openPresence, signIn } from './sharing';

const EMAIL = 'ana@uabc.edu.mx';

test.beforeEach(({ page }) => drawRarely(page));

/** The panel counts the people only while there is a connection. */
async function expectConnected(page: Page): Promise<void> {
  const panel = page.locator('#presence-panel-root');
  await expect(panel).toContainText('Sesión de ana');
  await expect(panel).toContainText(/\d+ comparten? su ubicación/);
  await expect(panel.getByRole('status')).toBeEmpty();
}

test('the browser receives neither the email nor the token', async ({
  page,
  baseURL,
}) => {
  const bodies: Promise<string>[] = [];
  page.on('response', (response) => {
    const { origin, pathname } = new URL(response.url());
    if (origin === baseURL && pathname.startsWith('/auth/')) {
      bodies.push(response.text().catch(() => ''));
    }
  });
  await page.goto('/');
  await signIn(page, EMAIL);
  const panel = page.locator('#presence-panel-root');
  await expect(panel).toContainText('Sesión de ana');
  await expectConnected(page);
  await expect(page).toHaveURL('/');

  const stored = await page.evaluate(() =>
    JSON.stringify([
      { ...localStorage },
      { ...sessionStorage },
      document.cookie,
    ])
  );
  const cookies = decodeURIComponent(
    JSON.stringify(await page.context().cookies(baseURL))
  );
  const received = [
    await page.content(),
    stored,
    cookies,
    ...(await Promise.all(bodies)),
  ].join();
  expect(received).toContain('id-ana');
  expect(received).not.toContain(EMAIL);
  expect(received).not.toContain('eyJ');
  expect(stored).not.toContain('id-ana');
});

test('the session survives a reload until the person signs out', async ({
  page,
}) => {
  const panel = page.locator('#presence-panel-root');
  const signInLink = page.getByRole('link', {
    name: 'Iniciar sesión con Google',
  });
  await page.goto('/');
  await signIn(page, EMAIL);
  await expectConnected(page);

  await page.reload();
  await openPresence(page);
  await expectConnected(page);

  const closed = page.waitForEvent('requestfinished', (request) =>
    request.url().endsWith('/auth/logout')
  );
  await panel.getByRole('button', { name: 'Salir' }).click();
  await closed;
  await expect(signInLink).toBeVisible();

  await page.reload();
  await openPresence(page);
  await expect(signInLink).toBeVisible();
});

test('a person whose session expired is asked to sign in when sharing', async ({
  page,
}) => {
  const expiresAt = Date.now() + 60_000;
  await page.route('**/auth/session', (route) =>
    route.fulfill({ json: { name: 'Ana', expiresAt } })
  );
  // The Durable Object can keep the connection open after the session expires
  await page.routeWebSocket('**/ws?*', () => {});
  await page.goto('/');
  await openPresence(page);
  await page.getByRole('button', { name: 'Compartir mi ubicación' }).click();
  await page.getByRole('checkbox', { name: /acepto compartir/ }).check();

  await page.clock.setFixedTime(expiresAt);
  await page.getByRole('button', { name: 'Aceptar y compartir' }).click();
  await expect(page.locator('#toast-box')).toHaveText(
    'Tu sesión expiró. Inicia sesión de nuevo.'
  );
  await expect(
    page.getByRole('link', { name: 'Iniciar sesión con Google' })
  ).toBeVisible();
});

test('a person whose session the server no longer accepts is asked to sign in', async ({
  page,
}) => {
  let dropConnection = async (): Promise<void> => {};
  await page.routeWebSocket('**/ws?*', (socket) => {
    socket.connectToServer();
    dropConnection = () => socket.close({ code: 1011 });
  });
  await page.goto('/');
  await signIn(page, EMAIL);
  await expectConnected(page);

  await page.context().clearCookies();
  await dropConnection();
  await expect(page.locator('#toast-box')).toHaveText(
    'Tu sesión expiró. Inicia sesión de nuevo.'
  );
  await expect(
    page.getByRole('link', { name: 'Iniciar sesión con Google' })
  ).toBeVisible();
});

test('the header counts people only while the person is connected', async ({
  page,
}) => {
  let dropConnection = async (): Promise<void> => {};
  let isServerDown = false;
  await page.routeWebSocket('**/ws?*', (socket) => {
    if (isServerDown) return;
    socket.connectToServer();
    dropConnection = () => socket.close({ code: 1011 });
  });
  const people = peopleButton(page);
  const close = page.getByRole('button', { name: 'Cerrar Personas' });
  await page.goto('/');
  await waitForBuildings(page);
  await expect(people).toHaveText('Personas');

  await signIn(page, EMAIL);
  await expectConnected(page);
  await close.click();
  await expect(people).toBeVisible();
  await expect(people).toHaveText(/Personas · \d+/);

  await test.step('it hides when the connection is lost', async () => {
    isServerDown = true;
    await dropConnection();
    await expect(people).toHaveText('Personas');
    isServerDown = false;
  });

  await test.step('it returns after a reload and hides on sign-out', async () => {
    await page.reload();
    await expect(people).toHaveText(/Personas · \d+/);
    await openPresence(page);
    await page.getByRole('button', { name: 'Salir' }).click();
    await close.click();
    await expect(people).toHaveText('Personas');
  });
});
