import type { Locator, Page } from '@playwright/test';

/** In the step "Personas" or in the banner, which are never visible at once. */
export const stopButton = (page: Page): Locator =>
  page.getByRole('button', { name: /^(Dejar de compartir|Detener)$/ });

export async function openPresence(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Personas/ }).click();
}

/**
 * Draws the map once per interval, for a test that does not need it to move
 * smoothly. Without a GPU, several maps at full speed leave no time for the
 * actions of the test.
 */
export async function drawRarely(page: Page, intervalMs = 1000): Promise<void> {
  await page.addInitScript((delay) => {
    window.requestAnimationFrame = (draw) =>
      window.setTimeout(() => draw(performance.now()), delay);
  }, intervalMs);
}

/** Signs in through the account page of the fake Google and returns to the map. */
export async function signIn(
  page: Page,
  email = 'ana@uabc.edu.mx'
): Promise<void> {
  await openPresence(page);
  await chooseAccount(page, email);
}

/** With the step "Personas" open. */
export async function chooseAccount(page: Page, email: string): Promise<void> {
  await page.getByRole('link', { name: 'Iniciar sesión con Google' }).click();
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
}

export async function startSharing(page: Page, email?: string): Promise<void> {
  await signIn(page, email);
  await acceptSharing(page);
}

/** With the step "Personas" open. */
export async function acceptSharing(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Compartir mi ubicación' }).click();
  await page.getByRole('checkbox', { name: /acepto compartir/ }).check();
  await page.getByRole('button', { name: 'Aceptar y compartir' }).click();
}
