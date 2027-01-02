import { expect, test, type Page } from '@playwright/test';
import { waitForBuildings } from './panel';
import { drawRarely } from './sharing';

const visibleNames = (page: Page): Promise<string[]> =>
  page.locator('.campus-label-pill:visible').allTextContents();

test('the names that fit do not depend on when their font loads', async ({
  page,
}) => {
  // At this size, a label fits only with its own font
  await page.setViewportSize({ width: 1600, height: 900 });
  await drawRarely(page, 200);
  await page.goto('/');
  await waitForBuildings(page);
  await expect.poll(() => visibleNames(page)).not.toHaveLength(0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1000);
  const expected = await visibleNames(page);

  let loadFont = (): void => undefined;
  const isFontAllowed = new Promise<void>((resolve) => {
    loadFont = resolve;
  });
  await page.route(/bricolage.*\.woff2/, async (route) => {
    await isFontAllowed;
    await route.continue();
  });
  await page.reload({ waitUntil: 'commit' });
  await expect.poll(() => visibleNames(page)).not.toHaveLength(0);
  loadFont();
  await expect.poll(() => visibleNames(page)).toEqual(expected);
});

test.describe('on a phone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test('a pinch zooms the map, or the page outside the map', async ({
    page,
  }) => {
    await drawRarely(page, 100);
    await page.goto('/');
    await waitForBuildings(page);
    await expect.poll(() => visibleNames(page)).not.toHaveLength(0);
    const devtools = await page.context().newCDPSession(page);
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      touchPoints: { x: number; y: number; id: number }[]
    ) => devtools.send('Input.dispatchTouchEvent', { type, touchPoints });
    /** Two fingers that separate along a horizontal line. */
    const pinch = async (x: number, y: number) => {
      const fingers = (gap: number) => [
        { x: x - gap, y, id: 0 },
        { x: x + gap, y, id: 1 },
      ];
      await touch('touchStart', fingers(40));
      for (let gap = 50; gap <= 150; gap += 10) {
        await touch('touchMove', fingers(gap));
      }
      await touch('touchEnd', []);
    };
    const pageZoom = () => page.evaluate(() => visualViewport!.scale);

    const before = await visibleNames(page);
    await pinch(195, 300);
    await expect.poll(() => visibleNames(page)).not.toEqual(before);
    expect(await pageZoom()).toBe(1);

    await pinch(195, 800);
    await expect.poll(pageZoom).toBeGreaterThan(1);
  });
});
