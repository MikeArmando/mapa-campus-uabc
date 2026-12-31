import { expect, test, type Locator, type Page } from '@playwright/test';
import { drawRarely, startSharing } from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };
const EMOJI = /[\u{1F000}-\u{1FAFF}\u2600-\u27BF]/u;

test.use({ permissions: ['geolocation'], geolocation: LIBRARY });

async function expectDrawnIcon(button: Locator, name: string): Promise<void> {
  await expect(button).toHaveAccessibleName(name);
  await expect(button).not.toHaveText(EMOJI);
  const icon = button.locator('svg');
  await expect(icon).toBeVisible();
  await expect(icon).toHaveAttribute('aria-hidden', 'true');
}

async function openBuilding(page: Page, name: string): Promise<void> {
  await page.getByRole('searchbox', { name: /^Buscar edificio/ }).fill(name);
  await page
    .locator('#search-panel-root')
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .click();
}

test('the actions of the map have drawn icons and keep their names', async ({
  page,
}) => {
  await page.goto('/');
  const toolbar = page.getByRole('toolbar');

  await test.step('in the panel', async () => {
    await expectDrawnIcon(page.locator('#tab-explore'), 'Explorar');
    await expectDrawnIcon(page.locator('#tab-presence'), 'Personas');
    await expectDrawnIcon(
      page.locator('#btn-toggle-drawer'),
      'Mostrar u ocultar panel'
    );
  });

  await test.step('in the toolbar, whose options have only text', async () => {
    const [locate, options] = ['¿Dónde estoy?', 'Opciones del mapa'];
    await expectDrawnIcon(toolbar.getByRole('button').nth(0), locate);
    await expectDrawnIcon(toolbar.getByRole('button').nth(1), options);
    await toolbar.getByRole('button', { name: options }).click();
    await expect(page.locator('#map-options').getByRole('button')).toHaveText([
      'Etiquetas',
      'Modo ligero',
      'Restablecer cámara',
    ]);
  });

  await test.step('in the search and the card of a building', async () => {
    await openBuilding(page, 'E45');
    await expectDrawnIcon(
      page.locator('#search-panel-root').getByTitle('Borrar búsqueda'),
      'Borrar búsqueda'
    );
    const buttons = page
      .getByRole('article', { name: 'Detalles de E45' })
      .getByRole('button');
    await expect(buttons).toHaveCount(4);
    await expectDrawnIcon(buttons.nth(0), 'Cerrar ficha del edificio');
    await expectDrawnIcon(buttons.nth(1), 'Cómo llegar');
    await expectDrawnIcon(buttons.nth(2), 'Copiar enlace directo');
    await expectDrawnIcon(buttons.nth(3), 'Centrar');
  });

  await test.step('during the navigation', async () => {
    await page.getByRole('button', { name: 'Cómo llegar' }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Aceptar' })
      .click();
    const guide = page.getByRole('region', { name: 'Navegación' });
    await expectDrawnIcon(
      guide.getByRole('button', { name: 'Centrar en mí' }),
      'Centrar en mí'
    );
    await expectDrawnIcon(
      guide.getByRole('button', { name: 'Ver destino' }),
      'Ver destino'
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
  await expect(summary.locator('.note-bubble svg')).toBeVisible();
  await summary.click();
  await expectDrawnIcon(row, 'Leer nota de Cimarrón anónimo');

  await row.click();
  const profile = page.locator('#person-card-root');
  await expectDrawnIcon(profile.locator('.icon-btn'), 'Cerrar perfil');
  await expectDrawnIcon(
    profile.getByRole('button', { name: 'Reportar nota' }),
    'Reportar nota'
  );
  await expect(page.locator('body')).not.toHaveText(EMOJI);

  await page.getByRole('button', { name: 'Detener' }).click();
  await expectDrawnIcon(
    page.getByRole('button', { name: 'Compartir ubicación' }),
    'Compartir ubicación'
  );
  await context.close();
});
