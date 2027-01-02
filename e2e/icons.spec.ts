import { expect, test, type Locator } from '@playwright/test';
import { chooseBuilding, notice, peopleButton } from './panel';
import { drawRarely, openPresence, startSharing, stopButton } from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };
const EMOJI = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/u;

test.use({ permissions: ['geolocation'], geolocation: LIBRARY });

test.beforeEach(({ page }) => drawRarely(page));

async function expectDrawnIcon(button: Locator, name: string): Promise<void> {
  await expect(button).toHaveAccessibleName(name);
  await expect(button).not.toHaveText(EMOJI);
  const icon = button.locator('svg');
  await expect(icon).toBeVisible();
  await expect(icon).toHaveAttribute('aria-hidden', 'true');
}

test('the actions of the map have drawn icons and keep their names', async ({
  page,
}) => {
  await page.goto('/');
  const toolbar = page.getByRole('toolbar');

  await test.step('in the panel', async () => {
    await expectDrawnIcon(peopleButton(page), 'Personas');
  });

  await test.step('in the toolbar, whose options have only text', async () => {
    const [locate, options] = ['¿Dónde estoy?', 'Opciones del mapa'];
    await expectDrawnIcon(toolbar.getByRole('button').nth(0), locate);
    await expectDrawnIcon(toolbar.getByRole('button').nth(1), options);
    await toolbar.getByRole('button', { name: options }).click();
    const menu = page.locator('#map-options');
    await expect(menu).toHaveText(
      'Nombres de edificiosModo ligeroVer todo el campus'
    );
    await expect(menu.locator('svg')).toHaveCount(0);
  });

  await test.step('in the search and the card of a building', async () => {
    await page.getByRole('searchbox', { name: /^Buscar edificio/ }).fill('E45');
    await expectDrawnIcon(
      page.locator('#search-panel-root').getByTitle('Borrar búsqueda'),
      'Borrar búsqueda'
    );
    await chooseBuilding(page, 'E45');
    const buttons = page
      .getByRole('article', { name: 'Detalles de E45' })
      .getByRole('button');
    await expect(buttons).toHaveCount(5);
    await expectDrawnIcon(buttons.nth(0), 'Volver a los resultados');
    await expectDrawnIcon(buttons.nth(1), 'Cerrar ficha del edificio');
    await expectDrawnIcon(buttons.nth(2), 'Cómo llegar');
    await expectDrawnIcon(buttons.nth(3), 'Copiar enlace');
    await expectDrawnIcon(buttons.nth(4), 'Centrar');
  });

  await test.step('during the navigation', async () => {
    await page.getByRole('button', { name: 'Cómo llegar' }).click();
    await expect(notice(page).getByRole('listitem').locator('svg')).toHaveCount(
      2
    );
    await notice(page).getByRole('button', { name: 'Aceptar' }).click();
    const guide = page.getByRole('region', { name: 'Navegación' });
    await expectDrawnIcon(
      guide.getByRole('button', { name: 'Ver destino' }),
      'Ver destino'
    );
    await expectDrawnIcon(
      guide.getByRole('button', { name: 'Terminar' }),
      'Terminar'
    );
    const destination = page.locator('.campus-label-pill.is-destination');
    await expect(destination).toHaveText('E45');
    await expect(destination.locator('svg')).toBeVisible();
  });

  await expect(page.locator('body')).not.toHaveText(EMOJI);
});

test('the notes have drawn icons', async ({ browser, page, request }) => {
  test.slow();
  await request.post('/api/dev/simulate', { data: { count: 0 } });
  const context = await browser.newContext({
    permissions: ['geolocation'],
    geolocation: LIBRARY,
  });
  const author = await context.newPage();
  await drawRarely(author);
  await author.goto('/');
  await startSharing(author, 'ana@uabc.edu.mx');
  await author.getByLabel('Tu nota').fill('Hola');
  await author.getByRole('button', { name: 'Publicar nota' }).click();

  await page.goto('/');
  await startSharing(page, 'reader@uabc.edu.mx');
  const row = page
    .locator('.building-people-list')
    .getByRole('button', { name: 'Leer nota de Cimarrón anónimo' });
  const summary = page.getByRole('button', { name: 'Tú y 1 más' });
  await expect(summary.locator('.note-bubble')).toBeVisible();
  await summary.click();
  await expectDrawnIcon(row, 'Leer nota de Cimarrón anónimo');

  await row.click();
  const profile = page.locator('#person-card-root');
  await expectDrawnIcon(profile.getByRole('button').first(), 'Cerrar perfil');
  await expectDrawnIcon(
    profile.getByRole('button', { name: 'Reportar nota' }),
    'Reportar nota'
  );
  await expect(page.locator('body')).not.toHaveText(EMOJI);

  await stopButton(page).click();
  await profile.getByRole('button', { name: 'Cerrar perfil' }).click();
  await openPresence(page);
  await expectDrawnIcon(
    page.getByRole('button', { name: 'Compartir mi ubicación' }),
    'Compartir mi ubicación'
  );
  await context.close();
});
