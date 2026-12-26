import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { BUILD_URL } from '../playwright.config';

function publishedPolicy(): string {
  const headers = readFileSync('public/_headers', 'utf8');
  return /^\s+Content-Security-Policy: (.+)$/m.exec(headers)?.[1] ?? '';
}

test('the published pages work under their security policy', async ({
  page,
}) => {
  const policy = publishedPolicy();
  expect(policy).toContain("default-src 'self'");

  const blocked: string[] = [];
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy')) {
      blocked.push(message.text());
    }
  });
  await page.route(`${BUILD_URL}/**`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy': policy },
    });
  });

  await page.goto(BUILD_URL);
  await expect(page.locator('#stat-buildings')).not.toHaveText('0 edificios');
  await page.evaluate(() => document.fonts.ready);
  expect(blocked).toEqual([]);

  await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'document.title = "injected"';
    document.head.append(script);
  });
  await expect.poll(() => blocked.length).toBe(1);
  await expect(page).not.toHaveTitle('injected');

  blocked.length = 0;
  await page.goto(`${BUILD_URL}/privacidad.html`);
  await expect(page.locator('body')).toHaveCSS('padding-top', '24px');
  // Requests can still be in progress, such as the one for the icon
  await page.unrouteAll({ behavior: 'wait' });
  expect(blocked).toEqual([]);
});
