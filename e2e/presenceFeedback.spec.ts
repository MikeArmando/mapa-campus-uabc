import { expect, test } from '@playwright/test';
import { drawRarely, startSharing } from './sharing';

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
  await expect(panel).toContainText('Compartiendo sin nombre (±8 m)');
});
