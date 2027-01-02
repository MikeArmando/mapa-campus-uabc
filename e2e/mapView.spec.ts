import { expect, test, type Page } from '@playwright/test';
import { searchField, waitForBuildings, waitForStillView } from './panel';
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

/** Pixels with the color of the ground that have sea on all four sides. */
async function groundOverSea(page: Page): Promise<number> {
  const screenshot = (await page.screenshot()).toString('base64');
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const { width, height } = image;
    const context = new OffscreenCanvas(width, height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    // The blue roofs have less green
    const isSea = (i: number): boolean => {
      const [red, green, blue] = pixels.subarray(i * 4);
      return red < 90 && green > 160 && blue > 190;
    };
    const reach = 12;
    const sides = [1, -1, width, -width];
    let count = 0;
    for (let y = reach; y < height - reach; y++) {
      for (let x = reach; x < width - reach; x++) {
        const i = y * width + x;
        const [red, , blue] = pixels.subarray(i * 4);
        if (red < blue + 20) continue;
        const isSurrounded = sides.every((side) => {
          for (let n = 1; n <= reach; n++) if (isSea(i + side * n)) return true;
          return false;
        });
        if (isSurrounded) count++;
      }
    }
    return count;
  }, screenshot);
}

test('the sea covers the ground when seen from far above', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 640 });
  // By day, the sea and the ground have very different colors
  await page.clock.setFixedTime('2027-01-02T20:00:00Z');
  await drawRarely(page, 100);
  await page.goto('/');
  await waitForBuildings(page);
  // The clouds can pass over the sea
  await page.getByRole('button', { name: 'Opciones del mapa' }).click();
  await page.getByRole('switch', { name: 'Modo ligero' }).click();

  await page.mouse.move(600, 150);
  for (let step = 0; step < 15; step++) await page.mouse.wheel(0, 500);
  await page.mouse.down();
  await page.mouse.move(600, 500, { steps: 4 });
  await page.mouse.up();
  await waitForStillView(page.getByText('Enología', { exact: true }));

  expect(await groundOverSea(page)).toBe(0);
});

const loading = (page: Page) => page.getByText('Cargando el mapa…');
const loadingFailed = (page: Page) =>
  page.getByText('No se pudieron cargar los edificios. Recarga la página.');

test('the map says that it is loading until the buildings appear', async ({
  page,
}) => {
  await drawRarely(page);
  let release = (): void => undefined;
  const isReleased = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/data/campus.geojson', async (route) => {
    await isReleased;
    await route.continue();
  });
  await page.goto('/');
  await expect(loading(page)).toBeVisible();

  release();
  await waitForBuildings(page);
  await expect(loading(page)).toHaveCount(0);
});

test('the map says so if the buildings fail to load', async ({ page }) => {
  await drawRarely(page);
  await page.route('**/data/campus.geojson', (route) => route.abort());
  await page.goto('/');
  await expect(loadingFailed(page)).toBeVisible();
  await expect(loading(page)).toHaveCount(0);
});

test('the map says so if the browser cannot draw it', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/');
  await expect(
    page.getByText('No se pudo mostrar el mapa.', { exact: true })
  ).toBeVisible();
  await expect(loading(page)).toHaveCount(0);
});

test.describe('on a phone', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test('a person who searches is told that the buildings failed to load', async ({
    page,
  }) => {
    await drawRarely(page);
    let fail = async (): Promise<void> => {};
    await page.route('**/data/campus.geojson', (route) => {
      fail = () => route.abort();
    });
    const isRequested = page.waitForRequest('**/data/campus.geojson');
    await page.goto('/');
    await isRequested;
    await searchField(page).click();
    await expect(
      page.getByRole('button', { name: 'Volver al mapa' })
    ).toBeVisible();
    await fail();
    await expect(page.locator('#toast-box')).toHaveText(
      'No se pudieron cargar los edificios. Recarga la página.'
    );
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
    /** Two fingers on a horizontal line, each one `gap` from the center. */
    const pinch = async (
      x: number,
      y: number,
      [from, to]: [number, number]
    ) => {
      const fingers = (gap: number) => [
        { x: x - gap, y, id: 0 },
        { x: x + gap, y, id: 1 },
      ];
      await touch('touchStart', fingers(from));
      for (let step = 1; step <= 10; step++) {
        const gap = from + ((to - from) * step) / 10;
        await touch('touchMove', fingers(gap));
      }
      await touch('touchEnd', []);
    };
    const pageZoom = () => page.evaluate(() => visualViewport!.scale);

    const before = await visibleNames(page);
    await pinch(195, 300, [40, 140]);
    await expect.poll(() => visibleNames(page)).not.toEqual(before);
    expect(await pageZoom()).toBe(1);

    await pinch(195, 800, [40, 80]);
    await expect.poll(pageZoom).toBeGreaterThan(1);

    // The page can be so large that only the map is on the screen
    await pinch(195, 100, [140, 40]);
    await expect.poll(pageZoom).toBe(1);
  });
});
