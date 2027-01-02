import { expect, test, type Page } from '@playwright/test';
import {
  card,
  chooseBuilding,
  guide,
  notice,
  positionInView,
  returnStrip,
  searchFromGuide,
  selectedLabel,
  startNavigation,
  waitForBuildings,
  waitForStillView,
} from './panel';
import { drawRarely, startSharing } from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };

/** How far the own figure is from the center of the view, if it is there */
async function distanceToCenter(page: Page): Promise<number | null> {
  const box = await ownFigure(page).boundingBox();
  return (
    box && Math.abs(box.x + box.width / 2 - page.viewportSize()!.width / 2)
  );
}

test.use({
  viewport: { width: 390, height: 844 },
  permissions: ['geolocation'],
  geolocation: LIBRARY,
});

const toast = (page: Page) => page.locator('#toast-box');
const locateButton = (page: Page) =>
  page.getByRole('button', { name: '¿Dónde estoy?' });
const ownFigure = (page: Page) => page.getByText('Tú', { exact: true });
const destination = (page: Page) =>
  page.locator('.is-destination', { hasText: /^E45$/ });

async function askForDirections(page: Page, building = 'E45'): Promise<void> {
  await chooseBuilding(page, building);
  await page.getByRole('button', { name: 'Cómo llegar' }).click();
}

async function labelsOverDestination(page: Page): Promise<string[]> {
  return page.locator('.campus-label-pill:visible').evaluateAll((labels) => {
    const isDestination = (label: Element) =>
      label.classList.contains('is-destination');
    const box = labels.find(isDestination)!.getBoundingClientRect();
    return labels
      .filter((label) => {
        const other = label.getBoundingClientRect();
        return (
          !isDestination(label) &&
          other.left < box.right &&
          other.right > box.left &&
          other.top < box.bottom &&
          other.bottom > box.top
        );
      })
      .map((label) => label.textContent ?? '');
  });
}

test('a visitor without a session sees themself and their destination', async ({
  page,
}) => {
  test.slow();
  await page.addInitScript(() => {
    const original = navigator.geolocation.watchPosition.bind(
      navigator.geolocation
    );
    navigator.geolocation.watchPosition = (...args) => {
      document.documentElement.dataset.locationRequested = 'true';
      return original(...args);
    };
  });
  await page.goto('/');
  await askForDirections(page);

  await test.step('after accepting the notice', async () => {
    await expect(notice(page)).toContainText(
      'Nadie más puede ver tu ubicación'
    );
    await expect(page.locator('html')).not.toHaveAttribute(
      'data-location-requested',
      'true'
    );
    await notice(page).getByRole('button', { name: 'Aceptar' }).click();
    await expect(guide(page)).toContainText('Vas hacia E45');
  });

  await test.step('both are on the map', async () => {
    await expect(ownFigure(page)).toBeInViewport();
    await expect(destination(page)).toBeInViewport();
  });

  await test.step('until the person stops', async () => {
    await guide(page).getByRole('button', { name: 'Terminar' }).click();
    await expect(toast(page)).toHaveText('Navegación terminada.');
    await expect(guide(page)).toBeHidden();
    await expect(destination(page)).toBeHidden();
    await expect(ownFigure(page)).toBeHidden();
  });
});

test('"¿Dónde estoy?" only centers the view during the navigation', async ({
  page,
}) => {
  await page.goto('/');
  await startNavigation(page, 'E55');
  await expect(ownFigure(page)).toBeInViewport();
  await waitForStillView(ownFigure(page));
  expect(await distanceToCenter(page)).toBeGreaterThan(40);

  for (let touch = 0; touch < 2; touch++) {
    await locateButton(page).click();
    await expect.poll(() => distanceToCenter(page)).toBeLessThan(25);
    await expect(locateButton(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(guide(page)).toBeVisible();
  }

  await test.step('and hides the person again after the navigation', async () => {
    await guide(page).getByRole('button', { name: 'Terminar' }).click();
    await locateButton(page).click();
    await expect(ownFigure(page)).toBeVisible();
    await locateButton(page).click();
    await expect(ownFigure(page)).toBeHidden();
  });
});

test('"¿Dónde estoy?" keeps the navigation while the buildings load again', async ({
  page,
}) => {
  await drawRarely(page);
  await page.goto('/');
  await startNavigation(page, 'E45');
  await expect(ownFigure(page)).toBeVisible();

  let release = (): void => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/data/campus.geojson', async (route) => {
    await released;
    await route.continue();
  });
  await page.reload();
  await expect(locateButton(page)).toHaveAttribute('aria-pressed', 'true');
  await locateButton(page).click();
  release();
  await expect(guide(page)).toContainText('Vas hacia E45');
  await expect(destination(page)).toHaveCount(1);
});

test('the navigation continues after a reload in which the buildings fail to load', async ({
  page,
}) => {
  await drawRarely(page);
  await page.goto('/');
  await startNavigation(page, 'E45');
  await expect(ownFigure(page)).toBeVisible();

  await page.route('**/data/campus.geojson', (route) => route.abort());
  await page.reload();
  await expect(page.getByText('No se pudieron cargar')).toBeVisible();
  await page.unroute('**/data/campus.geojson');
  await page.reload();
  await expect(guide(page)).toContainText('Vas hacia E45');
});

test('"¿Dónde estoy?" hides the person if the buildings fail to load', async ({
  page,
}) => {
  await drawRarely(page);
  await page.goto('/');
  await startNavigation(page, 'E45');
  await page.route('**/data/campus.geojson', (route) => route.abort());
  await page.reload();
  await expect(page.getByText('No se pudieron cargar')).toBeVisible();
  await expect(ownFigure(page)).toBeVisible();
  await locateButton(page).click();
  await expect(ownFigure(page)).toBeHidden();
});

test('"¿Dónde estoy?" centers the view once the navigation finds the person', async ({
  page,
  context,
}) => {
  await context.setGeolocation({ ...LIBRARY, accuracy: 400 });
  await page.goto('/');
  await startNavigation(page, 'E55');
  await expect(toast(page)).toContainText('señal');
  await expect(toast(page)).toBeHidden();
  await locateButton(page).click();
  await expect(toast(page)).toContainText('señal');
  await context.setGeolocation(LIBRARY);
  await expect.poll(() => distanceToCenter(page)).toBeLessThan(25);
  await expect(guide(page)).toBeVisible();
});

test.describe('while the map looks for the person', () => {
  test.beforeEach(async ({ page, context }) => {
    await context.setGeolocation({ ...LIBRARY, accuracy: 400 });
    await page.goto('/');
    await startNavigation(page, 'E45');
    await expect(toast(page)).toContainText('señal');
    await locateButton(page).click();
  });

  test('the view stays on the destination if they ask for it', async ({
    page,
    context,
  }) => {
    await guide(page).getByRole('button', { name: 'Ver destino' }).click();
    await context.setGeolocation(LIBRARY);
    await expect(ownFigure(page)).toBeVisible();
    await waitForStillView(destination(page));
    await expect(destination(page)).toBeInViewport();
  });

  test('the view stays on another building if they choose it', async ({
    page,
    context,
  }) => {
    await searchFromGuide(page);
    await chooseBuilding(page, 'E55');
    await waitForStillView(selectedLabel(page));
    const before = await selectedLabel(page).boundingBox();
    await context.setGeolocation(LIBRARY);
    await expect(ownFigure(page)).toHaveCount(1);
    await page.waitForTimeout(1500);
    expect(await selectedLabel(page).boundingBox()).toEqual(before);
  });
});

test('another building becomes the destination without a second notice', async ({
  page,
}) => {
  await page.goto('/');
  await startNavigation(page, 'E45');
  await searchFromGuide(page);

  await test.step('the destination does not offer directions', async () => {
    await chooseBuilding(page, 'E45');
    await expect(card(page)).toBeVisible();
    await expect(
      card(page).getByRole('button', { name: 'Cómo llegar' })
    ).toBeHidden();
    await page.getByRole('button', { name: 'Volver a los resultados' }).click();
  });

  await askForDirections(page, 'E55');
  await expect(notice(page)).toBeHidden();
  await expect(guide(page)).toContainText('Vas hacia E55');
  await expect(page.locator('.is-destination')).toHaveText('E55');
  await expect(page.locator('.is-destination')).toBeInViewport();
});

test('the card of the destination offers directions again when the permission is lost', async ({
  page,
}) => {
  await drawRarely(page);
  await page.addInitScript(() => {
    const original = navigator.geolocation.watchPosition.bind(
      navigator.geolocation
    );
    navigator.geolocation.watchPosition = (onPosition, onError, options) => {
      window.addEventListener('permission-lost', () => {
        const denied = { code: 1, PERMISSION_DENIED: 1 };
        onError?.(denied as GeolocationPositionError);
      });
      return original(onPosition, onError, options);
    };
  });
  await page.goto('/');
  await startNavigation(page, 'E45');
  await searchFromGuide(page);
  await chooseBuilding(page, 'E45');
  const navigate = card(page).getByRole('button', { name: 'Cómo llegar' });
  await expect(card(page)).toBeVisible();
  await expect(navigate).toBeHidden();

  await page.evaluate(() => window.dispatchEvent(new Event('permission-lost')));
  await expect(navigate).toBeVisible();
  await expect(card(page).getByRole('heading')).toBeFocused();
});

test('the destination stays marked while the person uses the map', async ({
  page,
}) => {
  await page.goto('/');
  await askForDirections(page);
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(destination(page)).toBeInViewport();

  await test.step('after moving the view', async () => {
    await page.mouse.move(200, 400);
    await page.mouse.down();
    await page.mouse.move(200, 430, { steps: 4 });
    await page.mouse.up();
    await expect(destination(page)).toBeInViewport();
  });

  await test.step('after looking at another building', async () => {
    await searchFromGuide(page);
    await chooseBuilding(page, 'E55');
    await page.getByRole('button', { name: 'Cerrar ficha' }).click();
    await guide(page).getByRole('button', { name: 'Ver destino' }).click();
    await expect(destination(page)).toBeInViewport();
    await expect(ownFigure(page)).toBeInViewport();
  });
});

test('the guide folds to uncover the map', async ({ page }) => {
  await page.goto('/');
  await askForDirections(page);
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(destination(page)).toBeInViewport();
  const toggle = guide(page).getByRole('button', {
    name: 'Opciones de navegación',
  });
  const stopButton = guide(page).getByRole('button', { name: 'Terminar' });
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  await test.step('not when the person moves the view', async () => {
    await page.mouse.move(200, 400);
    await page.mouse.down();
    await page.mouse.move(200, 430, { steps: 4 });
    await page.mouse.up();
    await expect(stopButton).toBeVisible();
  });

  await test.step('after touching the map', async () => {
    await waitForStillView(destination(page));
    await page.mouse.click(30, 100);
    await expect(stopButton).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(guide(page)).toContainText('Vas hacia E45');
    await expect(destination(page)).toBeInViewport();
  });

  await test.step('and opens again after touching any part of it', async () => {
    await guide(page).click({ position: { x: 20, y: 20 } });
    await expect(stopButton).toBeVisible();
  });

  await test.step('and with the keyboard', async () => {
    await toggle.press('Enter');
    await expect(stopButton).toBeHidden();
    await expect(toggle).toBeFocused();
    await toggle.press('Enter');
    await expect(stopButton).toBeVisible();
  });
});

test('the guide shows what the destination has, if known', async ({ page }) => {
  await drawRarely(page);
  await page.goto('/');
  await askForDirections(page, 'E57');
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(guide(page)).toContainText('Laboratorios de cómputo LD1 a LD5');
  await guide(page).getByRole('button', { name: 'Terminar' }).click();

  await askForDirections(page, 'E11');
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(guide(page)).toContainText('Vas hacia E11');
  await expect(guide(page).getByRole('paragraph')).toBeHidden();
});

test.describe('on a phone on its side', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test('the guide folds after touching the map', async ({ page }) => {
    await page.goto('/');
    await askForDirections(page);
    await notice(page).getByRole('button', { name: 'Aceptar' }).click();
    await expect(destination(page)).toBeInViewport();
    const stopButton = guide(page).getByRole('button', { name: 'Terminar' });
    await waitForStillView(destination(page));
    await page.mouse.click(450, 60);
    await expect(stopButton).toBeHidden();
    await guide(page)
      .getByRole('button', { name: 'Opciones de navegación' })
      .click();
    await expect(stopButton).toBeVisible();
  });

  // E55 has one of the longest cards
  test('the way back to the guide stays above a long card', async ({
    page,
  }) => {
    await drawRarely(page);
    await page.goto('/');
    await askForDirections(page);
    await notice(page).getByRole('button', { name: 'Aceptar' }).click();
    await expect(destination(page)).toBeInViewport();
    await searchFromGuide(page);
    await chooseBuilding(page, 'E55');
    await expect(returnStrip(page)).toBeInViewport({ ratio: 1 });
    await expect(card(page)).toBeInViewport({ ratio: 1 });

    await test.step('the details scroll and the buttons stay', async () => {
      // Not enough for the whole card
      await page.setViewportSize({ width: 844, height: 350 });
      const services = card(page).getByText(/^Coordinación de Arquitectura/);
      await expect(services).not.toBeInViewport({ ratio: 1 });
      await services.hover();
      await page.mouse.wheel(0, 500);
      // The scroll moves by whole pixels, and the text ends between two
      await expect(services).toBeInViewport({ ratio: 0.98 });
      await expect(card(page).getByRole('button')).toHaveCount(5);
      for (const button of await card(page).getByRole('button').all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
      }
    });

    await test.step('the card gives its place to the guide', async () => {
      await returnStrip(page).click();
      await expect(card(page)).toBeHidden();
      await expect(guide(page)).toBeInViewport({ ratio: 1 });
    });
  });
});

test.describe('on a desktop', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  // E20 has close neighbors
  test('no other label covers the destination', async ({ page }) => {
    await page.goto('/');
    await askForDirections(page, 'E20');
    await notice(page).getByRole('button', { name: 'Aceptar' }).click();
    await expect(page.locator('.is-destination')).toBeInViewport();
    await page.mouse.move(700, 300);
    for (let step = 0; step < 3; step++) {
      await page.waitForTimeout(2000);
      expect(await labelsOverDestination(page)).toEqual([]);
      await page.mouse.wheel(0, 300);
    }
  });

  test('the guide stays open after touching the map', async ({ page }) => {
    await page.goto('/');
    await askForDirections(page);
    await notice(page).getByRole('button', { name: 'Aceptar' }).click();
    await expect(destination(page)).toBeInViewport();
    await waitForStillView(destination(page));
    await page.mouse.click(700, 100);
    await expect(guide(page).getByRole('button')).toHaveText([
      'Ver destino',
      'Terminar',
      'Buscar otro edificio',
    ]);
    await expect(
      guide(page).getByRole('button', { name: 'Terminar' })
    ).toBeVisible();
  });
});

test('the navigation goes on after reloads, without centering the view on them', async ({
  page,
}) => {
  test.slow();
  await page.goto('/');
  const building = page.locator('#labels-container').getByText('E25 (IIO)');
  await expect(building).toBeInViewport();
  await page.waitForTimeout(1000);
  const initialView = await positionInView(building);
  await askForDirections(page);
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(destination(page)).toBeInViewport();

  await test.step('the second reload comes before the buildings load', async () => {
    const buildings = '**/data/campus.geojson';
    await page.route(buildings, () => {});
    const requested = page.waitForRequest(buildings);
    await page.reload();
    await requested;
    await page.unroute(buildings);
    await page.reload();
  });

  await expect(guide(page)).toContainText('Vas hacia E45');
  await expect(destination(page)).toBeInViewport();
  await expect(ownFigure(page)).toBeVisible();
  await expect(notice(page)).toBeHidden();
  await page.waitForTimeout(1000);
  const view = await positionInView(building);
  expect(Math.abs(view.x - initialView.x)).toBeLessThan(5);
  expect(Math.abs(view.y - initialView.y)).toBeLessThan(5);
});

test('a reload keeps the card that was open during the navigation', async ({
  page,
}) => {
  await drawRarely(page);
  await page.goto('/');
  await askForDirections(page);
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(destination(page)).toBeInViewport();
  await searchFromGuide(page);
  await chooseBuilding(page, 'E55');

  await page.reload();
  await expect(returnStrip(page)).toContainText('E45');
  await expect(
    page.getByRole('article', { name: 'Detalles de E55' })
  ).toBeInViewport({ ratio: 1 });
  await expect(guide(page)).toBeHidden();
});

test('a stopped navigation does not come back after a reload', async ({
  page,
}) => {
  await drawRarely(page);
  await page.goto('/');
  await askForDirections(page);
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await guide(page).getByRole('button', { name: 'Terminar' }).click();

  await page.reload();
  await waitForBuildings(page);
  await expect(guide(page)).toBeHidden();
  await expect(destination(page)).toBeHidden();
  await expect(ownFigure(page)).toBeHidden();
});

test('the navigation does not appear in another tab', async ({
  page,
  context,
}) => {
  await drawRarely(page);
  await page.goto('/');
  await askForDirections(page);
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(guide(page)).toContainText('Vas hacia E45');

  // The map saves the navigation when it closes
  await page.goto('/privacidad.html');
  const otherTab = await context.newPage();
  await otherTab.goto('/');
  await waitForBuildings(otherTab);
  await expect(guide(otherTab)).toBeHidden();
  await expect(destination(otherTab)).toBeHidden();
});

test('without the permission, a reload explains it and ends the navigation', async ({
  page,
}) => {
  await drawRarely(page);
  await page.goto('/');
  await askForDirections(page);
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(ownFigure(page)).toBeInViewport();

  // Clearing the permission would end the navigation before the reload
  await page.addInitScript(() => {
    navigator.geolocation.watchPosition = (_onPosition, onError) => {
      const denied = { code: 1, PERMISSION_DENIED: 1 };
      window.setTimeout(() => onError?.(denied as GeolocationPositionError));
      return 1;
    };
  });
  await page.reload();
  await expect(toast(page)).toContainText('Falta el permiso de ubicación');
  await waitForBuildings(page);
  await expect(guide(page)).toBeHidden();
  await expect(destination(page)).toBeHidden();
});

test('the location and the destination do not leave the device', async ({
  page,
}) => {
  await drawRarely(page);
  await page.goto('/');
  await askForDirections(page);
  const sent: string[] = [];
  page.on('request', (request) =>
    sent.push(`${request.url()} ${request.postData() ?? ''}`)
  );
  page.on('websocket', (socket) =>
    socket.on('framesent', ({ payload }) => sent.push(String(payload)))
  );
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(ownFigure(page)).toBeInViewport();
  await page.waitForTimeout(6000);

  await page.reload();
  await expect(guide(page)).toContainText('Vas hacia E45');
  await expect(ownFigure(page)).toBeVisible();

  const personal = /31\.86|116\.66|E45|b-18/;
  const readStored = () =>
    page.evaluate(() => ({
      tab: JSON.stringify({ ...sessionStorage }),
      rest: JSON.stringify([
        { ...localStorage },
        document.cookie,
        window.location.href,
      ]),
    }));
  const whileOpen = await readStored();
  expect(whileOpen.tab + whileOpen.rest).not.toMatch(personal);

  // Another page of the site shows what the map saved when it closed
  await page.goto('/privacidad.html');
  const afterClosing = await readStored();
  expect(afterClosing.tab).toContain('b-18');
  expect(afterClosing.tab).not.toMatch(/31\.86|116\.66/);
  expect(afterClosing.rest).not.toMatch(personal);
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.filter((data) => personal.test(data))).toEqual([]);
});

test('going back from the notice does not start the guide', async ({
  page,
}) => {
  await drawRarely(page);
  await page.goto('/');
  await askForDirections(page);
  await expect(notice(page).getByRole('heading')).toBeFocused();
  await expect(card(page)).toBeHidden();
  await notice(page)
    .getByRole('button', { name: 'Volver al edificio' })
    .click();
  await expect(notice(page)).toBeHidden();
  await expect(card(page).getByRole('heading')).toBeFocused();
  await expect(
    page.getByRole('button', { name: 'Volver a los resultados' })
  ).toBeVisible();
  await expect(guide(page)).toBeHidden();
  await expect(ownFigure(page)).toBeHidden();
});

test('the notice warns a person who already shares in Presence', async ({
  page,
}) => {
  await drawRarely(page);
  await page.goto('/');
  await startSharing(page);
  await page.getByRole('button', { name: 'Cerrar Personas' }).click();
  await askForDirections(page);
  await expect(notice(page)).toContainText(
    'cualquier persona con cuenta de la UABC puede ver tu ubicación'
  );
  await expect(notice(page)).not.toContainText('Nadie más');

  await test.step('until they stop sharing', async () => {
    await page.getByRole('button', { name: 'Detener' }).click();
    await expect(notice(page)).toContainText(
      'Nadie más puede ver tu ubicación'
    );
  });
});
