import { expect, test } from '@playwright/test';
import { BUILD_URL } from '../playwright.config';

test('the published map only contacts its own origin', async ({ page }) => {
  const otherOrigins = new Set<string>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== BUILD_URL) {
      otherOrigins.add(url.origin);
    }
  });

  await page.goto(BUILD_URL);
  await expect(page.locator('#stat-buildings')).not.toHaveText('0 edificios');
  await page.evaluate(() => document.fonts.ready);

  expect([...otherOrigins]).toEqual([]);
});
