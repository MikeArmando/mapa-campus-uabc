import { expect, test } from '@playwright/test';
import { panel, searchField } from './panel';
import { drawRarely, signIn, startSharing, stopButton } from './sharing';

test.use({
  permissions: ['geolocation'],
  geolocation: { latitude: 31.86481, longitude: -116.66721, accuracy: 8 },
  viewport: { width: 390, height: 844 },
});

test.beforeEach(async ({ page }) => {
  await drawRarely(page);
  await page.goto('/');
});

test('one state and one button to stop are always visible while sharing', async ({
  page,
}) => {
  await startSharing(page);
  const state = page
    .getByText('Compartes tu ubicación', { exact: true })
    .filter({ visible: true });
  const stop = stopButton(page);
  const expectOneOfEach = async (): Promise<void> => {
    await expect(state).toHaveCount(1);
    await expect(stop).toHaveCount(1);
    await expect(stop).toBeInViewport({ ratio: 1 });
  };

  await test.step('in the Personas step', expectOneOfEach);

  await test.step('in the search', async () => {
    await page.getByRole('button', { name: 'Cerrar Personas' }).click();
    await expectOneOfEach();
  });

  await test.step('while searching', async () => {
    await searchField(page).click();
    await expectOneOfEach();
  });

  await stop.click();
  await expect(state).toHaveCount(0);
  await expect(stop).toHaveCount(0);
});

test('stopping from the map confirms it with a message', async ({ page }) => {
  await startSharing(page);
  await page.getByRole('button', { name: 'Cerrar Personas' }).click();
  await stopButton(page).click();

  await expect(page.locator('#toast-box')).toHaveText(
    'Dejaste de compartir tu ubicación.'
  );
  await expect(page.locator('#toast-box')).toBeVisible();
});

test('nothing in the interface moves if the person asked for less motion', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    for (const type of ['transitionrun', 'animationstart']) {
      document.addEventListener(type, ({ target }) => {
        const moved = document.documentElement.dataset.moved ?? '';
        const { id, className } = target as HTMLElement;
        document.documentElement.dataset.moved = `${moved}${type} ${id || className}\n`;
      });
    }
  });
  await startSharing(page);
  await page.getByRole('switch', { name: 'Mostrar mi nombre' }).click();
  await page.getByRole('button', { name: 'Cerrar Personas' }).click();
  await stopButton(page).click();
  await expect(page.locator('#toast-box')).toBeVisible();

  await page.evaluate(() => new Promise(requestAnimationFrame));
  await expect(page.locator('html')).not.toHaveAttribute('data-moved');
});

test('withdrawing the consent stops sharing', async ({ page }) => {
  await startSharing(page);
  await expect(stopButton(page)).toBeVisible();
  const revoke = page.getByRole('button', { name: 'Revocar permiso' });
  await revoke.click();

  await expect(
    page.getByText('Dejaste de compartir tu ubicación.')
  ).toBeVisible();
  await expect(stopButton(page)).toBeHidden();
  await expect(revoke).toBeHidden();
  await page.getByRole('button', { name: 'Compartir mi ubicación' }).click();
  await expect(
    page.getByRole('checkbox', { name: /acepto compartir/ })
  ).not.toBeChecked();
});

test('the name is shown from the start only if the person chose it in the consent', async ({
  page,
}) => {
  await signIn(page);
  const share = page.getByRole('button', { name: 'Compartir mi ubicación' });
  const showName = page.getByRole('switch', { name: 'Mostrar mi nombre' });
  await share.click();
  await expect(showName).not.toBeChecked();
  await showName.check();
  await page.getByRole('checkbox', { name: /acepto compartir/ }).check();
  await page.getByRole('button', { name: 'Aceptar y compartir' }).click();

  await expect(panel(page)).toContainText('Con tu nombre, ±8 m');
  await expect(showName).toBeChecked();

  await stopButton(page).click();
  await share.click();
  await expect(panel(page)).toContainText('Sin tu nombre, ±8 m');
  await expect(showName).not.toBeChecked();
});

test('a touch on the map keeps the consent open', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Compartir mi ubicación' }).click();
  const consent = page.getByRole('checkbox', { name: /acepto compartir/ });
  await consent.check();
  await page.mouse.click(20, 120);
  await expect(consent).toBeChecked();
  await expect(consent).toBeVisible();
});
