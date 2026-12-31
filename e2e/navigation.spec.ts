import { expect, test, type Page } from '@playwright/test';
import { startSharing } from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };

test.use({
  viewport: { width: 390, height: 844 },
  permissions: ['geolocation'],
  geolocation: LIBRARY,
});

const notice = (page: Page) => page.getByRole('dialog');
const guide = (page: Page) => page.getByRole('region', { name: 'Navegación' });
const ownFigure = (page: Page) => page.getByText('Tú', { exact: true });
const destination = (page: Page) =>
  page.locator('.is-destination', { hasText: /^E45$/ });

async function askForDirections(page: Page, building = 'E45'): Promise<void> {
  await page
    .getByRole('searchbox', { name: /^Buscar edificio/ })
    .fill(building);
  await page
    .locator('#search-panel-root')
    .getByRole('button', { name: new RegExp(`^${building}`) })
    .click();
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
    await expect(guide(page)).toContainText('Hacia E45');
  });

  await test.step('both are on the map', async () => {
    await expect(ownFigure(page)).toBeInViewport();
    await expect(destination(page)).toBeInViewport();
  });

  await test.step('until the person stops', async () => {
    await guide(page).getByRole('button', { name: 'Terminar' }).click();
    await expect(guide(page)).toBeHidden();
    await expect(destination(page)).toBeHidden();
    await expect(ownFigure(page)).toBeHidden();
  });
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
    await page.locator('#btn-toggle-drawer').click();
    await page.getByRole('searchbox', { name: /^Buscar edificio/ }).fill('E55');
    await page
      .locator('#search-panel-root')
      .getByRole('button', { name: /^E55/ })
      .click();
    await page.getByRole('button', { name: 'Cerrar ficha' }).click();
    await page.locator('#btn-toggle-drawer').click();
    await guide(page)
      .getByRole('button', { name: 'Opciones de navegación' })
      .click();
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
    await page.mouse.click(30, 200);
    await expect(stopButton).toBeHidden();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(guide(page)).toContainText('Hacia E45');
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
  await page.goto('/');
  await askForDirections(page, 'E57');
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(guide(page)).toContainText('Laboratorios de cómputo LD1 a LD5');
  await guide(page).getByRole('button', { name: 'Terminar' }).click();

  await page.locator('#btn-toggle-drawer').click();
  await askForDirections(page, 'E11');
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(guide(page)).toContainText('Hacia E11');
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
    await page.mouse.click(450, 60);
    await expect(stopButton).toBeHidden();
    await guide(page)
      .getByRole('button', { name: 'Opciones de navegación' })
      .click();
    await expect(stopButton).toBeVisible();
  });

  // E55 has one of the longest cards
  test('the guide stays on the screen above a long card', async ({ page }) => {
    await page.goto('/');
    await askForDirections(page);
    await notice(page).getByRole('button', { name: 'Aceptar' }).click();
    await expect(destination(page)).toBeInViewport();
    await page.getByRole('searchbox', { name: /^Buscar edificio/ }).fill('E55');
    await page
      .locator('#search-panel-root')
      .getByRole('button', { name: /^E55/ })
      .click();
    const card = page.getByRole('article', { name: 'Detalles de E55' });
    await expect(guide(page)).toBeInViewport({ ratio: 1 });
    await expect(card).toBeInViewport({ ratio: 1 });

    await test.step('the details scroll and the buttons stay', async () => {
      const services = card.getByText(/^Coordinación de Arquitectura/);
      await expect(services).not.toBeInViewport({ ratio: 1 });
      await services.hover();
      await page.mouse.wheel(0, 500);
      await expect(services).toBeInViewport({ ratio: 1 });
      await expect(card.getByRole('button')).toHaveCount(4);
      for (const button of await card.getByRole('button').all()) {
        await expect(button).toBeInViewport({ ratio: 1 });
      }
    });

    await test.step('the card gives its place to the open guide', async () => {
      const toggle = guide(page).getByRole('button', {
        name: 'Opciones de navegación',
      });
      await toggle.click();
      await expect(card).toBeHidden();
      await toggle.click();
      await expect(card).toBeInViewport({ ratio: 1 });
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
    await page.mouse.click(700, 100);
    await expect(guide(page).getByRole('button')).toHaveText([
      'Centrar en mí',
      'Ver destino',
      'Terminar',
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
  const initialView = (await building.boundingBox())!;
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

  await expect(guide(page)).toContainText('Hacia E45');
  await expect(destination(page)).toBeInViewport();
  await expect(ownFigure(page)).toBeVisible();
  await expect(notice(page)).toBeHidden();
  await page.waitForTimeout(1000);
  const view = (await building.boundingBox())!;
  expect(Math.abs(view.x - initialView.x)).toBeLessThan(5);
  expect(Math.abs(view.y - initialView.y)).toBeLessThan(5);
});

test('a reload keeps the card that was open during the navigation', async ({
  page,
}) => {
  await page.goto('/');
  await askForDirections(page);
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(destination(page)).toBeInViewport();
  await page.locator('#btn-toggle-drawer').click();
  await page.getByRole('searchbox', { name: /^Buscar edificio/ }).fill('E55');
  await page
    .locator('#search-panel-root')
    .getByRole('button', { name: /^E55/ })
    .click();

  await page.reload();
  await expect(guide(page)).toContainText('Hacia E45');
  await expect(
    page.getByRole('article', { name: 'Detalles de E55' })
  ).toBeInViewport({ ratio: 1 });
  await expect(
    guide(page).getByRole('button', { name: 'Terminar' })
  ).toBeHidden();
});

test('a stopped navigation does not come back after a reload', async ({
  page,
}) => {
  await page.goto('/');
  await askForDirections(page);
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await guide(page).getByRole('button', { name: 'Terminar' }).click();

  await page.reload();
  await expect(page.locator('#stat-buildings')).not.toHaveText('0 edificios');
  await expect(guide(page)).toBeHidden();
  await expect(destination(page)).toBeHidden();
  await expect(ownFigure(page)).toBeHidden();
});

test('the navigation does not appear in another tab', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await askForDirections(page);
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
  await expect(guide(page)).toContainText('Hacia E45');

  // The map saves the navigation when it closes
  await page.goto('/privacidad.html');
  const otherTab = await context.newPage();
  await otherTab.goto('/');
  await expect(otherTab.locator('#stat-buildings')).not.toHaveText(
    '0 edificios'
  );
  await expect(guide(otherTab)).toBeHidden();
  await expect(destination(otherTab)).toBeHidden();
});

test('without the permission, a reload explains it and ends the navigation', async ({
  page,
}) => {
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
  await expect(page.locator('#toast-box')).toContainText(
    'Falta el permiso de ubicación'
  );
  await expect(page.locator('#stat-buildings')).not.toHaveText('0 edificios');
  await expect(guide(page)).toBeHidden();
  await expect(destination(page)).toBeHidden();
});

test('the location and the destination do not leave the device', async ({
  page,
}) => {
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
  await expect(guide(page)).toContainText('Hacia E45');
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

test('cancelling the notice does not start the guide', async ({ page }) => {
  await page.goto('/');
  await askForDirections(page);
  await notice(page).getByRole('button', { name: 'Cancelar' }).click();
  await expect(notice(page)).toBeHidden();
  await expect(guide(page)).toBeHidden();
  await expect(ownFigure(page)).toBeHidden();
});

test('the notice warns a person who already shares in Presence', async ({
  page,
}) => {
  await page.goto('/');
  await startSharing(page);
  await page.getByRole('tab', { name: 'Explorar' }).click();
  await askForDirections(page);
  await expect(notice(page)).toContainText(
    'cualquier persona con cuenta de la UABC puede ver tu ubicación'
  );
  await expect(notice(page)).not.toContainText('Nadie más');
});
