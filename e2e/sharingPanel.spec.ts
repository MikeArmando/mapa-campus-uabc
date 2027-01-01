import { expect, test } from '@playwright/test';
import { startSharing } from './sharing';

test.use({
  permissions: ['geolocation'],
  geolocation: { latitude: 31.86481, longitude: -116.66721, accuracy: 8 },
  viewport: { width: 390, height: 844 },
});

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await startSharing(page);
});

test('one state and one button to stop are always visible while sharing', async ({
  page,
}) => {
  const state = page
    .getByText('Compartiendo sin nombre (±8 m)')
    .filter({ visible: true });
  const stop = page.getByRole('button', { name: 'Detener' });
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

  await test.step('with the search folded, apart from the panel', async () => {
    await page.getByRole('button', { name: 'Mostrar u ocultar panel' }).click();
    await expectOneOfEach();
    const { y } = (await page.locator('#panel').boundingBox())!;
    const button = (await stop.boundingBox())!;
    expect(button.y + button.height).toBeLessThan(y);
  });

  await stop.click();
  await expect(state).toHaveCount(0);
  await expect(stop).toHaveCount(0);
});

test('withdrawing the consent stops sharing', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Detener' })).toBeVisible();
  await page.getByRole('button', { name: 'Consentimiento' }).click();
  await page.getByRole('button', { name: 'Revocar' }).click();

  await expect(
    page.getByText('Dejaste de compartir tu ubicación.')
  ).toBeVisible();
  await page.getByRole('button', { name: 'Compartir ubicación' }).click();
  await expect(
    page.getByRole('checkbox', { name: /acepto compartir/ })
  ).not.toBeChecked();
});
