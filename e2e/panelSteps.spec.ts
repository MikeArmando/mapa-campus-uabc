import { expect, test, type Page } from '@playwright/test';
import {
  card,
  chooseBuilding,
  guide,
  panel,
  results,
  returnStrip,
  searchFromGuide,
  startNavigation,
  waitForBuildings,
} from './panel';
import { drawRarely, openPresence, signIn, startSharing } from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };
const SOUTH = { latitude: 31.8637, longitude: -116.6671, accuracy: 8 };

test.use({ permissions: ['geolocation'], geolocation: LIBRARY });

const searchField = (page: Page) =>
  page.getByRole('searchbox', { name: /^Buscar edificio/ });
const backToResults = (page: Page) =>
  page.getByRole('button', { name: 'Volver a los resultados' });
const heading = (page: Page, name: string) =>
  panel(page).getByRole('heading', { name, exact: true });
const mapTitle = (page: Page) => heading(page, 'Mapa Campus UABC');
const destination = (page: Page) => page.locator('.is-destination');

/** Middle of the default screen. */
const CENTER = { x: 640, y: 360 };

/** The view moves to the chosen building, and a touch would stop it. */
async function waitForCenteredView(page: Page): Promise<void> {
  const label = page.locator('.campus-label-pill.is-selected');
  await expect(async () => {
    const before = await label.boundingBox();
    await page.waitForTimeout(700);
    expect(before).not.toBeNull();
    expect(await label.boundingBox()).toEqual(before);
  }).toPass();
}

test('the card of a building replaces the list until the person goes back', async ({
  page,
}) => {
  await page.goto('/');
  const laboratories = page.getByRole('button', {
    name: 'Laboratorios',
    exact: true,
  });
  await laboratories.click();
  await searchField(page).fill('ciencias');
  const found = await results(page).count();
  expect(found).toBeGreaterThan(1);
  await results(page).first().press('Enter');

  await expect(card(page)).toBeVisible();
  await expect(card(page).getByRole('heading')).toBeFocused();
  await expect(searchField(page)).toBeHidden();
  await expect(results(page).first()).toBeHidden();

  await backToResults(page).press('Enter');
  await expect(card(page)).toBeHidden();
  await expect(mapTitle(page)).toBeFocused();
  await expect(searchField(page)).toHaveValue('ciencias');
  await expect(laboratories).toHaveAttribute('aria-pressed', 'true');
  await expect(results(page)).toHaveCount(found);
  await expect(page).toHaveURL('/');
});

test('closing the card of a building returns to the start', async ({
  page,
}) => {
  await page.goto('/');
  await waitForBuildings(page);
  const all = await results(page).count();

  await test.step('to the top of the list', async () => {
    await results(page).last().click();
    await page.getByRole('button', { name: 'Cerrar ficha' }).click();
    await expect(results(page).first()).toBeInViewport({ ratio: 1 });
  });

  await page.getByRole('button', { name: 'Biblioteca', exact: true }).click();
  await chooseBuilding(page, 'Biblioteca Central');
  await page.getByRole('button', { name: 'Cerrar ficha' }).click();
  await expect(card(page)).toBeHidden();
  await expect(mapTitle(page)).toBeFocused();
  await expect(searchField(page)).toHaveValue('');
  await expect(
    page.getByRole('button', { name: 'Todos', exact: true })
  ).toHaveAttribute('aria-pressed', 'true');
  await expect(results(page)).toHaveCount(all);
});

test('a building chosen outside the list does not offer to return to it', async ({
  page,
}) => {
  await page.goto('/?building=b-42');
  await expect(card(page)).toBeVisible();
  await expect(backToResults(page)).toBeHidden();

  await test.step('on the map', async () => {
    await page.goto('/');
    await chooseBuilding(page, 'E45');
    await expect(backToResults(page)).toBeVisible();
    await waitForCenteredView(page);
    await page.mouse.click(CENTER.x, CENTER.y);
    await expect(backToResults(page)).toBeHidden();
    await expect(card(page)).toBeVisible();
  });
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });

  test('the card of a building touched on the map keeps the focus', async ({
    page,
  }) => {
    await page.goto('/');
    await chooseBuilding(page, 'E45');
    await waitForCenteredView(page);
    await page.touchscreen.tap(CENTER.x, CENTER.y);
    await expect(backToResults(page)).toBeHidden();
    await expect(card(page)).toBeVisible();
    await expect(card(page).getByRole('heading')).toBeFocused();
  });
});

test('a person looks at another building without ending the navigation', async ({
  page,
}) => {
  await page.goto('/');
  await startNavigation(page, 'E45');
  await expect(heading(page, 'Hacia E45')).toBeFocused();
  await expect(card(page)).toBeHidden();

  await searchFromGuide(page);
  await expect(guide(page)).toBeHidden();
  await expect(mapTitle(page)).toBeFocused();

  await chooseBuilding(page, 'E55');
  await expect(card(page)).toContainText('E55');
  await expect(returnStrip(page)).toHaveText('Navegando a E45 · Volver');
  await expect(destination(page)).toHaveText('E45');

  await test.step('back with the strip', async () => {
    await returnStrip(page).click();
    await expect(heading(page, 'Hacia E45')).toBeFocused();
    await expect(card(page)).toBeHidden();
    await expect(returnStrip(page)).toBeHidden();
  });

  await test.step('back with the close button of the card', async () => {
    await searchFromGuide(page);
    await chooseBuilding(page, 'E55');
    await page.getByRole('button', { name: 'Cerrar ficha' }).click();
    await expect(heading(page, 'Hacia E45')).toBeFocused();
  });

  await test.step('the card of the destination has no strip', async () => {
    await searchFromGuide(page);
    await chooseBuilding(page, 'E45');
    await expect(card(page)).toContainText('E45');
    await expect(returnStrip(page)).toBeHidden();
  });
});

test('Escape goes back one step and does not end the navigation', async ({
  page,
}) => {
  await page.goto('/');

  await test.step('from a card to the results', async () => {
    await chooseBuilding(page, 'E45');
    await page.keyboard.press('Escape');
    await expect(card(page)).toBeHidden();
    await expect(searchField(page)).toHaveValue('E45');
  });

  await test.step('only the notice closes over a card', async () => {
    await results(page).first().click();
    await page.getByRole('button', { name: 'Cómo llegar' }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(card(page)).toBeVisible();
  });

  await test.step('only the menu closes over a card', async () => {
    await page.getByRole('button', { name: 'Opciones del mapa' }).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#map-options')).toBeHidden();
    await expect(card(page)).toBeVisible();
  });

  await test.step('from the search to the navigation, where it stays', async () => {
    await page.getByRole('button', { name: 'Cómo llegar' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Aceptar' })
      .click();
    await searchFromGuide(page);
    await page.keyboard.press('Escape');
    await expect(guide(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(guide(page)).toBeVisible();
    await expect(destination(page)).toHaveText('E45');
  });
});

test('"Personas" is a step that closes', async ({ page }) => {
  await page.goto('/');
  for (const close of [
    () => page.getByRole('button', { name: 'Cerrar Personas' }).click(),
    () => page.keyboard.press('Escape'),
  ]) {
    await openPresence(page);
    await expect(heading(page, 'Personas')).toBeFocused();
    await expect(searchField(page)).toBeHidden();
    await close();
    await expect(heading(page, 'Personas')).toBeHidden();
    await expect(mapTitle(page)).toBeFocused();
  }
});

test('turning the own location off does not take the focus', async ({
  page,
}) => {
  await page.goto('/');
  await startNavigation(page, 'E45');
  const locate = page.getByRole('button', { name: '¿Dónde estoy?' });
  await locate.press('Enter');
  await expect(guide(page)).toBeHidden();
  await expect(mapTitle(page)).toBeVisible();
  await expect(locate).toBeFocused();
});

test.describe('with another person who shares', () => {
  let author: Page;

  test.beforeEach(async ({ browser, request }) => {
    test.slow();
    await request.post('/api/dev/simulate', { data: { count: 0 } });
    const context = await browser.newContext({
      permissions: ['geolocation'],
      geolocation: LIBRARY,
    });
    author = await context.newPage();
    await drawRarely(author);
    await author.goto('/');
    await startSharing(author);
    await author.getByRole('checkbox', { name: /Mostrar mi nombre/ }).click();
  });

  test.afterEach(async () => {
    await author.context().close();
  });

  test('the profile of a person is a step that keeps the focus', async ({
    page,
    context,
  }) => {
    await context.setGeolocation(SOUTH);
    await page.goto('/');
    await signIn(page, 'reader@uabc.edu.mx');
    await page.getByRole('button', { name: 'Ver a ana' }).click();
    const profile = page.locator('#person-card-root article');
    await expect(profile.getByRole('heading')).toBeFocused();
    await expect(heading(page, 'Personas')).toBeHidden();

    await test.step('when the note of the person changes', async () => {
      const close = profile.getByRole('button', { name: 'Cerrar perfil' });
      await close.focus();
      await author.getByLabel('Tu nota').fill('Hola');
      await author.getByRole('button', { name: 'Publicar nota' }).click();
      await expect(profile).toContainText('Hola');
      await expect(close).toBeFocused();
    });

    await test.step('and all of it can be reached on a short screen', async () => {
      const { width, height } = page.viewportSize()!;
      await page.setViewportSize({ width: 844, height: 300 });
      const report = profile.getByRole('button', { name: 'Reportar nota' });
      await report.scrollIntoViewIfNeeded();
      await expect(report).toBeInViewport({ ratio: 0.98 });
      await page.setViewportSize({ width, height });
    });

    await test.step('and passes it on when the person leaves', async () => {
      await author.getByRole('button', { name: 'Detener' }).click();
      await expect(profile).toBeHidden();
      await expect(mapTitle(page)).toBeFocused();
    });
  });
});

for (const [name, viewport] of Object.entries({
  'a small phone': { width: 320, height: 568 },
  'a phone': { width: 390, height: 844 },
  'a phone on its side': { width: 844, height: 390 },
  'a desktop': { width: 1280, height: 720 },
})) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport });

    test('the sharing banner is above the map and beside the panel', async ({
      page,
    }) => {
      await page.goto('/');
      await startSharing(page);
      await page.getByRole('button', { name: 'Cerrar Personas' }).click();
      const banner = page.locator('.sharing-pill');
      await expect(banner).toBeInViewport({ ratio: 1 });
      await expect(async () => {
        const top = (await banner.boundingBox())!;
        const box = (await panel(page).boundingBox())!;
        expect(top.y).toBeLessThan(40);
        const isApart =
          top.y + top.height <= box.y || top.x >= box.x + box.width;
        expect(isApart).toBe(true);
      }).toPass();
    });
  });
}

test('on a desktop the panel is at the top left, 372 px wide', async ({
  page,
}) => {
  await page.goto('/');
  const box = (await panel(page).boundingBox())!;
  expect(box.width).toBe(372);
  expect(box.x).toBeLessThan(20);
  expect(box.y).toBeLessThan(20);
});
