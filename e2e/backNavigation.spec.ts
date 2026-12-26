import { expect, test } from '@playwright/test';
import { BUILD_URL } from '../playwright.config';

// The browser only restores a page from its back/forward cache, which Playwright
// turns off and the WebSocket of the development server prevents
test.use({
  baseURL: BUILD_URL,
  launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] },
});

test('the map is still there after leaving and pressing Back', async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.addEventListener('pageshow', (event) => {
      document.documentElement.dataset.restored = String(event.persisted);
    });
  });
  await page.goto('/');
  const map = page.locator('#canvas-container canvas');
  await expect(page.locator('#stat-buildings')).not.toHaveText('0 edificios');
  await expect(map).toBeVisible();

  await page.goto('/data/campus.geojson');
  // page.goBack() never resolves when the browser restores the page
  await page.evaluate(() => window.history.back());
  await expect(page.locator('html')).toHaveAttribute('data-restored', 'true');
  await expect(map).toBeVisible();
});
