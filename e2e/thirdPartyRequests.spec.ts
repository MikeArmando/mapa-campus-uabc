import { expect, test } from '@playwright/test';
import { BUILD_URL } from '../playwright.config';
import { waitForBuildings } from './panel';

test('the published map only contacts its own origin', async ({ page }) => {
  const otherOrigins = new Set<string>();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.origin !== BUILD_URL) {
      otherOrigins.add(url.origin);
    }
  });

  await page.goto(BUILD_URL);
  await waitForBuildings(page);
  await page.evaluate(() => document.fonts.ready);

  expect([...otherOrigins]).toEqual([]);
});
