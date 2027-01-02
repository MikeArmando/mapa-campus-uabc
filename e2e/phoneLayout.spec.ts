import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  card,
  chooseBuilding,
  controls,
  edgesOf,
  expectApart,
  guide,
  panel,
  searchField,
  selectedLabel,
  showAllButton,
  startNavigation,
  waitForBuildings,
  waitForStillView,
  type Edges,
} from './panel';
import { drawRarely, openPresence, startSharing, stopButton } from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };
const PHONE = { width: 390, height: 844 };
const SMALL_PHONE = { width: 320, height: 568 };
const SIDEWAYS_PHONE = { width: 844, height: 390 };

test.use({ permissions: ['geolocation'], geolocation: LIBRARY });

const credit = (page: Page) => page.getByRole('contentinfo');

/** The label is over the roof, so it is a little above the building. */
async function expectCentered(label: Locator, free: Edges): Promise<void> {
  await expect(async () => {
    const { left, right, bottom } = await edgesOf(label);
    const fromCenterX = (left + right) / 2 - (free.left + free.right) / 2;
    const fromCenterY = bottom - (free.top + free.bottom) / 2;
    expect(Math.abs(fromCenterX)).toBeLessThan(5);
    expect(fromCenterY).toBeLessThan(5);
    expect(fromCenterY).toBeGreaterThan(-90);
  }).toPass();
}

/** Free map around the red outline of the chosen building, in pixels. */
async function marginAroundChosen(page: Page): Promise<number> {
  const screenshot = (await page.screenshot()).toString('base64');
  const outline = await page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const { width, height } = image;
    const context = new OffscreenCanvas(width, height).getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, width, height).data;
    const box = { left: width, right: 0, top: height, bottom: 0 };
    for (let i = 0; i < width * height; i++) {
      const [red, green, blue] = pixels.subarray(i * 4);
      if (red < 220 || green > 75 || Math.abs(blue - 77) > 25) continue;
      box.left = Math.min(box.left, i % width);
      box.right = Math.max(box.right, i % width);
      box.top = Math.min(box.top, Math.floor(i / width));
      box.bottom = Math.max(box.bottom, Math.floor(i / width));
    }
    return box;
  }, screenshot);
  const { width } = page.viewportSize()!;
  const { top } = await edgesOf(panel(page));
  return Math.min(
    outline.left,
    width - 1 - outline.right,
    outline.top,
    top - outline.bottom
  );
}

/** Measures in the page, because a message can end before a slow test looks. */
function showMessage(page: Page): Promise<Edges & { isCovered: boolean }> {
  return page
    .getByRole('button', { name: '¿Dónde estoy?' })
    .evaluate((button: HTMLElement) => {
      button.click();
      const box = document.querySelector<HTMLElement>('#toast-box')!;
      for (const animation of box.getAnimations()) animation.finish();
      const { left, right, top, bottom } = box.getBoundingClientRect();
      const y = (top + bottom) / 2;
      const isCovered = [0.1, 0.5, 0.9].some((part) => {
        const x = left + (right - left) * part;
        return !box.contains(document.elementFromPoint(x, y));
      });
      return { left, right, top, bottom, isCovered };
    });
}

test('the message after stopping leaves the search field free', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await drawRarely(page);
  await page.goto('/');
  await startSharing(page);
  await page.getByRole('button', { name: 'Cerrar Personas' }).click();
  await searchField(page).click();
  const [messageBottom, fieldTop] = await stopButton(page).evaluate(
    (button: HTMLElement) => {
      button.click();
      const box = document.querySelector<HTMLElement>('#toast-box')!;
      for (const animation of box.getAnimations()) animation.finish();
      const field = document.querySelector('input[type="search"]')!;
      return [
        box.getBoundingClientRect().bottom,
        field.getBoundingClientRect().top,
      ];
    }
  );
  expect(messageBottom).toBeGreaterThan(0);
  expect(fieldTop).toBeGreaterThanOrEqual(messageBottom);

  await expect(page.locator('#toast-box')).toBeHidden();
  expect((await edgesOf(searchField(page))).top).toBe(fieldTop);
});

test('a message below the sharing banner leaves the search field free', async ({
  page,
}) => {
  await page.setViewportSize(PHONE);
  await drawRarely(page);
  await page.goto('/');
  await startSharing(page);
  let fail = async (): Promise<void> => {};
  await page.route('**/data/campus.geojson', (route) => {
    fail = () => route.abort();
  });
  const isRequested = page.waitForRequest('**/data/campus.geojson');
  await page.reload({ waitUntil: 'commit' });
  await isRequested;
  await searchField(page).click();
  await expect(stopButton(page)).toBeVisible();
  await fail();
  await expect(page.locator('#toast-box')).toBeVisible();
  await expectApart(page.locator('#toast-box'), searchField(page));
});

async function expectOptionsInReach(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Opciones del mapa' }).click();
  const options = page.locator('#map-options');
  expect((await edgesOf(options)).top).toBeGreaterThanOrEqual(0);
  expect((await edgesOf(options)).left).toBeGreaterThanOrEqual(0);
  const isCovered = await options.evaluate((menu) => {
    const { left, right, top, bottom } = menu.getBoundingClientRect();
    const x = (left + right) / 2;
    return [0.1, 0.3, 0.5, 0.7, 0.9].some((part) => {
      const y = top + (bottom - top) * part;
      return !menu.contains(document.elementFromPoint(x, y));
    });
  });
  expect(isCovered).toBe(false);
  const items = options.getByRole('switch').or(options.getByRole('button'));
  await expect(items).toHaveCount(3);
  for (const option of await items.all()) {
    await option.scrollIntoViewIfNeeded();
    // The scroll moves by whole pixels
    await expect(option).toBeInViewport({ ratio: 0.98 });
    await option.click({ trial: true });
  }
}

for (const [name, viewport] of Object.entries({
  'a small phone': SMALL_PHONE,
  'a narrow phone on its side': { width: 568, height: 320 },
})) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport });

    test('the options fit without scrolling', async ({ page }) => {
      await drawRarely(page);
      await page.goto('/');
      await page.getByRole('button', { name: 'Opciones del mapa' }).click();
      const hidden = await page
        .locator('#map-options')
        .evaluate((menu) => [
          menu.scrollWidth - menu.clientWidth,
          menu.scrollHeight - menu.clientHeight,
        ]);
      expect(hidden).toEqual([0, 0]);
    });

    test('the loading error stays free while sharing', async ({ page }) => {
      await drawRarely(page);
      await page.goto('/');
      await startSharing(page);
      await page.route('**/data/campus.geojson', (route) => route.abort());
      await page.reload();
      const error = page.getByText('No se pudieron cargar los edificios.');
      await expect(error).toBeVisible();
      await expect(stopButton(page)).toBeVisible();
      await expectApart(error, page.locator('#presence-banner-root'));
      await openPresence(page);
      await expectApart(error, controls(page));
    });

    test('the map controls leave the loading error free', async ({ page }) => {
      await drawRarely(page);
      await page.route('**/data/campus.geojson', (route) => route.abort());
      await page.goto('/');
      const error = page.getByText('No se pudieron cargar los edificios.');
      await expect(error).toBeVisible();
      await openPresence(page);
      await expectApart(error, controls(page));
      await expectApart(error, credit(page));
    });
  });
}

for (const [name, viewport] of Object.entries({
  'a small phone': SMALL_PHONE,
  'a phone': PHONE,
  'a wide phone': { width: 768, height: 501 },
  'a narrow phone on its side': { width: 568, height: 320 },
  'a tiny phone on its side': { width: 480, height: 320 },
  'half of a phone screen': { width: 360, height: 400 },
})) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport });

    test('the panel is at the bottom, with the controls above it', async ({
      page,
    }) => {
      await drawRarely(page);
      await page.goto('/');
      await waitForBuildings(page);

      const box = await edgesOf(panel(page));
      expect(box.left).toBe(0);
      expect(box.right).toBe(viewport.width);
      expect(box.bottom).toBe(viewport.height);
      expect(box.bottom - box.top).toBeLessThanOrEqual(viewport.height * 0.62);

      const expectControlsAbovePanel = async () => {
        const { top } = await edgesOf(panel(page));
        const { right, bottom } = await edgesOf(controls(page));
        expect(right).toBeGreaterThan(viewport.width - 20);
        expect(bottom).toBeLessThanOrEqual(top);
        expect(bottom).toBeGreaterThan(top - 20);
      };
      await expectControlsAbovePanel();
      await chooseBuilding(page, 'E55');
      await expect(card(page)).toBeVisible();
      await expectControlsAbovePanel();

      const creditBox = await edgesOf(credit(page));
      expect(creditBox.left).toBeLessThan(20);
      expect(creditBox.right).toBeLessThan(viewport.width - 4);
      expect(creditBox.top).toBeLessThan(20);
      for (const link of await credit(page).getByRole('link').all()) {
        await link.click({ trial: true });
      }
    });

    test('every option of the map can be reached over the tallest panel', async ({
      page,
    }) => {
      await drawRarely(page);
      await page.goto('/');
      await chooseBuilding(page, 'E55');
      await expect(card(page)).toBeVisible();
      await expectOptionsInReach(page);
    });

    test('the sharing banner does not cover the credit, the panel, the controls or the options', async ({
      page,
    }) => {
      await drawRarely(page);
      await page.goto('/');
      await startSharing(page);
      await page.getByRole('button', { name: 'Cerrar Personas' }).click();
      const banner = page.locator('.sharing-pill');
      await expectApart(banner, credit(page));
      await expectApart(banner, panel(page));
      await expectApart(banner, controls(page));
      await expectOptionsInReach(page);
    });
  });
}

for (const [name, viewport] of Object.entries({
  'a small phone': SMALL_PHONE,
  'a phone': PHONE,
})) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport });

    test('all of a large building fits in the map above its card', async ({
      page,
    }) => {
      await page.goto('/');
      await chooseBuilding(page, 'E40');
      await expect(card(page)).toBeVisible();
      await waitForStillView(selectedLabel(page));
      expect(await marginAroundChosen(page)).toBeGreaterThan(10);
    });
  });
}

test.describe('on a small phone with little height', () => {
  test.use({ viewport: { width: 320, height: 480 } });

  test('every action of the card is inside the screen', async ({ page }) => {
    await drawRarely(page);
    await page.goto('/');
    await chooseBuilding(page, 'E40');
    for (const name of ['Cómo llegar', 'Copiar enlace', 'Centrar']) {
      const action = card(page).getByRole('button', { name, exact: true });
      const { left, right } = await edgesOf(action);
      expect(left).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(320);
    }
  });
});

test.describe('on a narrow phone on its side', () => {
  test.use({ viewport: { width: 568, height: 320 } });

  test('a banner with a problem does not cover the controls', async ({
    page,
    context,
  }) => {
    await drawRarely(page);
    await context.setGeolocation({ ...LIBRARY, accuracy: 150 });
    await page.goto('/');
    await startSharing(page);
    await page.getByRole('button', { name: 'Cerrar Personas' }).click();
    const banner = page.locator('.sharing-pill');
    await expect(banner).toContainText('Señal GPS débil');
    await expectApart(banner, controls(page));
  });
});

test.describe('on a small phone', () => {
  test.use({ viewport: SMALL_PHONE });

  test('the button to publish a note is inside the screen', async ({
    page,
  }) => {
    await drawRarely(page);
    await page.goto('/');
    await startSharing(page);
    const publish = page.getByRole('button', { name: 'Publicar nota' });
    await publish.scrollIntoViewIfNeeded();
    expect((await edgesOf(publish)).right).toBeLessThanOrEqual(320 - 16);
  });
});

test.describe('on half of a phone screen', () => {
  test.use({ viewport: { width: 360, height: 400 } });

  test('nothing covers a message while sharing with a tall panel', async ({
    page,
  }) => {
    await drawRarely(page);
    await page.goto('/');
    await startSharing(page);
    await page.getByRole('button', { name: 'Cerrar Personas' }).click();
    await chooseBuilding(page, 'E55');
    await expect(card(page)).toBeVisible();
    expect((await showMessage(page)).isCovered).toBe(false);
  });
});

for (const [name, viewport] of Object.entries({
  'a small phone on its side': { width: 667, height: 375 },
  'a phone on its side': SIDEWAYS_PHONE,
  'a desktop': { width: 1280, height: 720 },
})) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport });

    test('the panel is at the top left', async ({ page }) => {
      await drawRarely(page);
      await page.goto('/');
      const box = await edgesOf(panel(page));
      expect(box.right - box.left).toBe(372);
      expect(box.left).toBe(16);
      expect(box.top).toBe(16);
    });

    test('the chosen building is in the middle of the map that the panel leaves free', async ({
      page,
    }) => {
      await page.goto('/');
      await chooseBuilding(page, 'E45');
      const { right } = await edgesOf(panel(page));
      await expectCentered(selectedLabel(page), {
        left: right,
        right: viewport.width,
        top: 0,
        bottom: viewport.height,
      });
    });
  });
}

test.describe('on a phone', () => {
  test.use({ viewport: PHONE });

  test('the chosen building is in the middle of the map that the panel leaves free', async ({
    page,
  }) => {
    await page.goto('/');
    await chooseBuilding(page, 'E45');
    await expect(card(page)).toBeVisible();
    await expectCentered(selectedLabel(page), {
      left: 0,
      right: PHONE.width,
      top: 0,
      bottom: (await edgesOf(panel(page))).top,
    });
  });

  test('the view glides to its new center when the panel folds', async ({
    page,
  }) => {
    await page.goto('/');
    await startNavigation(page, 'E45');
    const destination = page.locator('.is-destination');
    const own = page.getByText('Tú', { exact: true });
    await expect(own).toBeInViewport();
    const { top } = await edgesOf(panel(page));
    await waitForStillView(destination);

    const positions = await destination.evaluate(async (label) => {
      const seen = [label.getBoundingClientRect().top];
      document
        .querySelector<HTMLElement>('[aria-controls="navigation-options"]')!
        .click();
      // The number of frames per second depends on the computer
      for (let still = 0; still < 5;) {
        await new Promise(requestAnimationFrame);
        seen.push(label.getBoundingClientRect().top);
        still = seen.at(-1) === seen.at(-2) ? still + 1 : 0;
      }
      return seen;
    });
    const uncovered = (await edgesOf(panel(page))).top - top;
    const moved = positions.at(-1)! - positions[0];
    expect(Math.abs(moved - uncovered / 2)).toBeLessThan(3);
    const steps = positions.slice(1).map((y, i) => Math.abs(y - positions[i]));
    expect(Math.max(...steps)).toBeLessThan(moved / 2);
  });

  test('the person and the destination are above the panel', async ({
    page,
  }) => {
    await page.goto('/');
    await startNavigation(page, 'E45');
    await expect(async () => {
      const { top } = await edgesOf(panel(page));
      for (const label of [
        page.locator('.is-destination'),
        page.getByText('Tú', { exact: true }),
      ]) {
        const box = await edgesOf(label);
        expect(box.top).toBeGreaterThan(0);
        expect(box.bottom).toBeLessThan(top);
      }
    }).toPass();
  });

  test('the whole campus is seen from the south', async ({ page }) => {
    await page.goto('/');
    await waitForBuildings(page);
    const { top } = await edgesOf(panel(page));
    await expect(async () => {
      const labels = await page
        .locator('.campus-label-pill')
        .evaluateAll((pills) =>
          pills
            .map((pill) => pill.getBoundingClientRect())
            .filter(({ width }) => width > 0)
            .map(({ left, right, bottom }) => ({
              x: (left + right) / 2,
              y: bottom,
            }))
        );
      expect(labels.length).toBeGreaterThan(5);
      for (const { x, y } of labels) {
        expect(x).toBeGreaterThan(0);
        expect(x).toBeLessThan(PHONE.width);
        expect(y).toBeLessThan(top);
      }
    }).toPass();
  });

  test('the banner and the messages are at the top, below the credit', async ({
    page,
  }) => {
    await drawRarely(page);
    await page.goto('/');
    await startSharing(page);
    await page.getByRole('button', { name: 'Cerrar Personas' }).click();
    const creditBox = await edgesOf(credit(page));
    const banner = page.locator('.sharing-pill');
    await banner.evaluate((pill) => {
      for (const animation of pill.getAnimations()) animation.finish();
    });
    const bannerBox = await edgesOf(banner);
    const messageBox = await showMessage(page);
    expect(bannerBox.top).toBeGreaterThanOrEqual(creditBox.bottom);
    expect(messageBox.top).toBeGreaterThanOrEqual(bannerBox.bottom);
    expect(messageBox.bottom).toBeLessThan(PHONE.height / 4);
  });

  test('the panel leaves room for the system bar', async ({ page }) => {
    await drawRarely(page);
    await page.goto('/');
    await waitForBuildings(page);
    const devtools = await page.context().newCDPSession(page);
    await devtools.send('Emulation.setSafeAreaInsetsOverride', {
      insets: { bottom: 34 },
    });
    const { bottom } = await edgesOf(showAllButton(page));
    expect(bottom).toBeLessThanOrEqual(PHONE.height - 34);
    expect((await edgesOf(panel(page))).bottom).toBe(PHONE.height);
  });

  test('turning the phone keeps the step', async ({ page }) => {
    await drawRarely(page);
    await page.goto('/');
    await startNavigation(page, 'E45');
    await expect(guide(page)).toBeVisible();

    await page.setViewportSize(SIDEWAYS_PHONE);
    await expect(guide(page)).toBeVisible();
    expect((await edgesOf(panel(page))).top).toBeLessThan(20);

    await page.setViewportSize(PHONE);
    await expect(guide(page)).toBeVisible();
    expect((await edgesOf(panel(page))).bottom).toBe(PHONE.height);
  });
});
