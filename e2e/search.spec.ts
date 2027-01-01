import { expect, test, type Page } from '@playwright/test';
import {
  card,
  controls,
  expectApart,
  guide,
  panel,
  results,
  searchField,
  searchFromGuide,
  showAllButton,
  startNavigation,
} from './panel';
import { drawRarely, startSharing } from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };

test.use({ permissions: ['geolocation'], geolocation: LIBRARY });

test.beforeEach(({ page }) => drawRarely(page));

const shortcut = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });
const filters = (page: Page) =>
  page.getByRole('group', { name: 'Categoría' }).getByRole('button');
const count = (page: Page) => page.getByRole('status').getByText(/^\d+ edif/);
const backArrow = (page: Page) =>
  page.getByRole('button', { name: 'Volver al mapa' });
const groupTitles = (page: Page) =>
  panel(page).getByRole('heading', { level: 2 });

async function expectStart(page: Page): Promise<void> {
  await expect(shortcut(page, 'Biblioteca')).toBeVisible();
  await expect(results(page).first()).toBeHidden();
  await expect(searchField(page)).toHaveValue('');
}

test('each shortcut opens the card of its building', async ({ page }) => {
  await page.goto('/');
  for (const [name, building] of [
    ['Biblioteca', 'Biblioteca Central'],
    ['Cafetería', 'Cafetería'],
    ['Gimnasio', 'Gimnasio'],
    ['Vicerrectoría', 'E31 (Vicerrectoría)'],
  ]) {
    await expectStart(page);
    await shortcut(page, name).click();
    await expect(card(page).getByRole('heading')).toHaveText(building);
    await page.getByRole('button', { name: 'Cerrar ficha' }).click();
  }
});

test('the list appears when the person asks for it', async ({ page }) => {
  await page.goto('/');

  await test.step('with the button, grouped and without a count', async () => {
    await expectStart(page);
    await showAllButton(page).press('Enter');
    await expect(results(page).first()).toBeVisible();
    await expect(results(page)).toHaveCount(48);
    await expect(groupTitles(page)).toHaveText([
      'Servicios del campus',
      'Facultad de Ciencias',
      'Facultad de Ciencias Marinas',
      'Facultad de Enología y Gastronomía',
      'Facultad de Ingeniería, Arquitectura y Diseño',
      'Instituto de Investigaciones Oceanológicas',
      'Otros edificios',
    ]);
    await expect(count(page)).toBeHidden();
    await expect(shortcut(page, 'Gimnasio')).toBeHidden();
    await expect(filters(page).first()).toBeFocused();
  });

  await test.step('and the arrow returns to the start', async () => {
    await backArrow(page).click();
    await expectStart(page);
  });

  await test.step('by entering the search field', async () => {
    await searchField(page).click();
    await expect(results(page).first()).toBeVisible();
    await expect(searchField(page)).toBeFocused();
  });
});

test('a query shows a single list with its count', async ({ page }) => {
  await page.goto('/');
  await searchField(page).fill('oceanologicas');
  await expect(results(page)).toHaveCount(5);
  await expect(count(page)).toHaveText('5 edificios');
  await expect(groupTitles(page)).toHaveCount(0);

  await searchField(page).fill('bioterio');
  await expect(count(page)).toHaveText('1 edificio');
  await expect(results(page)).toHaveText(/^E8\s*Bioterio$/);
});

test('a filter counts its buildings and keeps them grouped', async ({
  page,
}) => {
  await page.goto('/');
  await showAllButton(page).click();
  await expect(filters(page)).toHaveText([
    'Todos',
    'Aulas',
    'Laboratorios',
    'Administración',
  ]);
  await filters(page).getByText('Laboratorios').click();
  await expect(count(page)).toHaveText('3 edificios');
  await expect(groupTitles(page)).toHaveText([
    'Facultad de Ciencias Marinas',
    'Facultad de Enología y Gastronomía',
    'Instituto de Investigaciones Oceanológicas',
  ]);
});

test('a search without results offers every building again', async ({
  page,
}) => {
  await page.goto('/');
  await showAllButton(page).click();
  await filters(page).getByText('Aulas').click();
  await searchField(page).fill('piscina');
  await expect(panel(page)).toContainText('Nada coincide con «piscina»');
  await expect(panel(page)).toContainText(
    'Prueba con la clave, como E12, o con parte del nombre de un servicio.'
  );
  await expect(count(page)).toBeHidden();

  await page.getByRole('button', { name: 'Ver todos los edificios' }).click();
  await expect(searchField(page)).toHaveValue('');
  await expect(filters(page).first()).toHaveAttribute('aria-pressed', 'true');
  await expect(results(page)).toHaveCount(48);
  await expect(results(page).first()).toBeVisible();
});

test('a filter without buildings says so', async ({ page }) => {
  await page.route('**/data/campus.geojson', async (route) => {
    const response = await route.fetch();
    const campus = await response.json();
    campus.features = campus.features.filter(
      (feature: { properties: { category?: string } }) =>
        feature.properties.category !== 'laboratorios'
    );
    await route.fulfill({ response, json: campus });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Ver los 45 edificios' }).click();
  await filters(page).getByText('Laboratorios').click();
  await expect(panel(page)).toContainText('No hay edificios de este tipo');
});

test('the keyboard searches, opens the first result and returns', async ({
  page,
}) => {
  await page.goto('/');
  await expect(showAllButton(page)).toBeVisible();

  await test.step('a shortcut of the browser with "/" does not', async () => {
    await page.keyboard.press('Control+/');
    await expectStart(page);
    await expect(searchField(page)).not.toBeFocused();
  });

  await test.step('"/" goes to the search field', async () => {
    await page.keyboard.press('/');
    await expect(searchField(page)).toBeFocused();
    await expect(searchField(page)).toHaveValue('');
  });

  await test.step('Enter opens the first result', async () => {
    await page.keyboard.type('marinas');
    const first = await results(page)
      .first()
      .locator('.building-item-title')
      .textContent();
    await page.keyboard.press('Enter');
    await expect(card(page).getByRole('heading')).toHaveText(first!);
    await expect(card(page).getByRole('heading')).toBeFocused();
  });

  await test.step('"/" returns from a card to the search field', async () => {
    await page.keyboard.press('/');
    await expect(card(page)).toBeHidden();
    await expect(searchField(page)).toBeFocused();
  });

  await test.step('"/" is a character inside the search field', async () => {
    await searchField(page).fill('');
    await page.keyboard.press('/');
    await expect(searchField(page)).toHaveValue('/');
  });

  await test.step('Escape returns to the start', async () => {
    await page.keyboard.press('Escape');
    await expectStart(page);
  });
});

test('"/" can be written in the note', async ({ page }) => {
  await page.goto('/');
  await startSharing(page);
  const note = page.getByLabel('Tu nota');
  await note.fill('Hoy 3');
  await note.press('/');
  await expect(note).toHaveValue('Hoy 3/');
  await expect(searchField(page)).toBeHidden();
});

test('the arrow returns to the navigation while there is one', async ({
  page,
}) => {
  await page.goto('/');
  await startNavigation(page, 'E45');
  await searchFromGuide(page);
  await expect(results(page).first()).toBeVisible();
  await results(page).last().scrollIntoViewIfNeeded();
  await backArrow(page).click();
  await expect(guide(page)).toBeVisible();

  await test.step('and the next search starts at the top of the list', async () => {
    await searchFromGuide(page);
    await expect(results(page).first()).toBeInViewport({ ratio: 1 });
  });
});

for (const [name, viewport] of Object.entries({
  'a small phone': { width: 320, height: 568 },
  'a phone': { width: 390, height: 844 },
  'a narrow phone on its side': { width: 568, height: 320 },
})) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport });

    test('searching takes almost the whole screen and hides the controls', async ({
      page,
    }) => {
      await page.goto('/');
      await expect(controls(page)).toBeVisible();
      await searchField(page).click();
      await expect(controls(page)).toBeHidden();
      const box = (await panel(page).boundingBox())!;
      expect(box.y).toBeLessThan(viewport.height * 0.1);
      expect(box.y + box.height).toBe(viewport.height);

      await searchField(page).fill('ciencias');
      await results(page).last().scrollIntoViewIfNeeded();
      await expect(results(page).last()).toBeInViewport({ ratio: 0.98 });

      await backArrow(page).click();
      await expect(controls(page)).toBeVisible();
    });

    test('the sharing banner stays above the search', async ({ page }) => {
      await page.goto('/');
      await startSharing(page);
      await page.getByRole('button', { name: 'Cerrar Personas' }).click();
      await searchField(page).click();
      await expectApart(page.locator('.sharing-pill'), panel(page));
    });
  });
}

test('on a desktop, every filter fits in one row', async ({ page }) => {
  await page.goto('/');
  await showAllButton(page).click();
  const first = (await filters(page).first().boundingBox())!;
  for (const filter of await filters(page).all()) {
    await expect(filter).toBeInViewport({ ratio: 1 });
    expect((await filter.boundingBox())!.y).toBe(first.y);
  }
});
