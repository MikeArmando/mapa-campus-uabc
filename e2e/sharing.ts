import type { Page } from '@playwright/test';

export async function openPresence(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Personas/ }).click();
}

/**
 * Draws the map once a second, for a person whose map is not under test. Without
 * a GPU, several maps at full speed leave no time for the one under test.
 */
export async function drawRarely(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.requestAnimationFrame = (draw) =>
      window.setTimeout(() => draw(performance.now()), 1000);
  });
}

/** Signs in through the account page of the fake Google and returns to the map. */
export async function signIn(
  page: Page,
  email = 'ana@uabc.edu.mx'
): Promise<void> {
  await openPresence(page);
  await page.getByRole('link', { name: 'Iniciar sesión con Google' }).click();
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
}

export async function startSharing(page: Page, email?: string): Promise<void> {
  await signIn(page, email);
  await page.getByRole('button', { name: 'Compartir ubicación' }).click();
  await page.getByRole('checkbox', { name: /acepto compartir/ }).check();
  await page.getByRole('button', { name: 'Aceptar y compartir' }).click();
}
