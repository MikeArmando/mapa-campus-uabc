import { expect, test } from '@playwright/test';
import { GOOGLE_URL } from '../playwright.config';
import { waitForBuildings } from './panel';
import { drawRarely, openPresence, signIn } from './sharing';

test.beforeEach(({ page }) => drawRarely(page));

for (const [name, viewport] of Object.entries({
  'a small phone': { width: 320, height: 568 },
  'a computer': { width: 1280, height: 720 },
})) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport });

    for (const [moment, address] of [
      ['before the sign-in', '/'],
      ['after a rejected sign-in', '/?sign-in=account'],
    ] as const) {
      test(`the sign-in and the privacy notice are visible without scrolling ${moment}`, async ({
        page,
      }) => {
        await page.goto(address);
        if (address === '/') await openPresence(page);
        await expect(
          page.getByRole('link', { name: 'Iniciar sesión con Google' })
        ).toBeInViewport({ ratio: 1 });
        await expect(
          page.getByRole('button', { name: 'Aviso de privacidad' })
        ).toBeInViewport({ ratio: 1 });
      });
    }
  });
}

test('the privacy notice can be read with the keyboard before signing in', async ({
  page,
}) => {
  await page.goto('/');
  await openPresence(page);
  await page.getByRole('link', { name: 'Iniciar sesión con Google' }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');

  const notice = page.getByRole('region', { name: 'Aviso de privacidad' });
  await expect(
    notice.getByText(/es responsable de Mapa Campus UABC/)
  ).toBeVisible();
  await expect(notice.getByRole('heading')).toBeFocused();

  const people = page.getByRole('heading', { name: 'Personas en el campus' });
  await page.keyboard.press('Escape');
  await expect(notice).toBeHidden();
  await expect(people).toBeFocused();

  await page
    .getByRole('button', { name: 'Aviso de privacidad' })
    .press('Enter');
  await notice
    .getByRole('button', { name: 'Volver a Personas' })
    .press('Enter');
  await expect(people).toBeFocused();
});

test('the privacy notice leads to the full notice', async ({ page }) => {
  await page.goto('/');
  await openPresence(page);
  await page.getByRole('button', { name: 'Aviso de privacidad' }).click();

  const opened = page.waitForEvent('popup');
  await page
    .getByRole('link', { name: 'Aviso de privacidad integral' })
    .click();
  await expect(
    (await opened).getByRole('heading', { name: 'Derechos ARCO' })
  ).toBeVisible();
});

test('sharing requires accepting the notice', async ({ page }) => {
  await page.goto('/');
  await signIn(page, 'ana@uabc.edu.mx');
  await page.getByRole('button', { name: 'Compartir mi ubicación' }).click();

  const consent = page.getByRole('checkbox', { name: /acepto compartir/ });
  const accept = page.getByRole('button', { name: 'Aceptar y compartir' });
  await expect(
    page.getByRole('region', { name: 'Compartir tu ubicación' })
  ).toContainText(
    'Te verá cualquier persona con cuenta de la UABC, incluido el personal.'
  );
  const opened = page.waitForEvent('popup');
  await page
    .getByRole('link', { name: 'aviso de privacidad', exact: true })
    .click();
  await expect(
    (await opened).getByRole('heading', {
      name: 'Aviso de privacidad integral',
    })
  ).toBeVisible();
  await expect(consent).not.toBeChecked();
  await expect(accept).toBeDisabled();
  await consent.check();
  await expect(accept).toBeEnabled();

  await test.step('each time the consent opens', async () => {
    await page.getByRole('button', { name: 'Volver a Personas' }).click();
    await page.getByRole('button', { name: 'Compartir mi ubicación' }).click();
    await expect(consent).not.toBeChecked();
    await expect(accept).toBeDisabled();
  });
});

test('a visitor without a session can open the privacy notice', async ({
  page,
}) => {
  await page.goto('/');
  const opened = page.waitForEvent('popup');
  await page
    .getByRole('contentinfo')
    .getByRole('link', { name: 'Aviso de privacidad' })
    .click();
  await expect(
    (await opened).getByRole('heading', {
      name: 'Aviso de privacidad integral',
    })
  ).toBeVisible();
});

test('an account outside the UABC is told why it cannot enter', async ({
  page,
}) => {
  await page.goto('/');
  await signIn(page, 'ana@gmail.com');
  await expect(
    page.getByText(/solo acepta tu cuenta institucional/)
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Compartir mi ubicación' })
  ).toHaveCount(0);
});

test('Google is contacted only when the person signs in', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  const isGoogle = (url: string) =>
    url.startsWith(GOOGLE_URL) || url.includes('google.com');

  await page.goto('/');
  await waitForBuildings(page);
  await openPresence(page);
  await expect(
    page.getByRole('link', { name: 'Iniciar sesión con Google' })
  ).toBeVisible();
  expect(requests.filter(isGoogle)).toEqual([]);
});
