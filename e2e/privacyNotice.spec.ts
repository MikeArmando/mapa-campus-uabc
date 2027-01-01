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

    test('the sign-in and the privacy notice are visible without scrolling', async ({
      page,
    }) => {
      await page.goto('/');
      await openPresence(page);
      await expect(
        page.getByRole('link', { name: 'Iniciar sesión con Google' })
      ).toBeInViewport({ ratio: 1 });
      await expect(
        page.getByRole('button', { name: 'Aviso de privacidad' })
      ).toBeInViewport({ ratio: 1 });
    });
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

  const dialog = page.getByRole('dialog', { name: 'Aviso de privacidad' });
  await expect(
    dialog.getByText(/es responsable de Mapa Campus UABC/)
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Aviso de privacidad' })
  ).toBeFocused();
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
  await page.getByRole('button', { name: 'Compartir ubicación' }).click();

  const consent = page.getByRole('checkbox', { name: /acepto compartir/ });
  const accept = page.getByRole('button', { name: 'Aceptar y compartir' });
  await expect(page.getByRole('dialog')).toContainText(
    'Te podrá ver en el mapa cualquier persona que entre con una cuenta de la UABC'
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
    page.getByRole('button', { name: 'Compartir ubicación' })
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
