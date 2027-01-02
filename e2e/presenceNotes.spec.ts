import {
  expect,
  test,
  type Browser,
  type Locator,
  type Page,
} from '@playwright/test';
import { drawRarely, startSharing, stopButton } from './sharing';

const LIBRARY = { latitude: 31.86481, longitude: -116.66721, accuracy: 8 };
const PLAZA = { latitude: 31.8643, longitude: -116.6675, accuracy: 8 };
const SOUTH = { latitude: 31.8637, longitude: -116.6671, accuracy: 8 };

test.beforeEach(async ({ request }) => {
  test.slow();
  await request.post('/api/dev/simulate', { data: { count: 0 } });
});

test.afterEach(async ({ browser }) => {
  await Promise.all(browser.contexts().map((context) => context.close()));
});

async function share(
  browser: Browser,
  email: string,
  geolocation: typeof LIBRARY,
  drawIntervalMs = 10_000
): Promise<Page> {
  const context = await browser.newContext({
    permissions: ['geolocation'],
    geolocation,
  });
  const page = await context.newPage();
  await drawRarely(page, drawIntervalMs);
  await page.goto('/');
  await startSharing(page, email);
  return page;
}

/**
 * The tests act mostly on the map of the reader, so it is drawn every second.
 * The maps of the authors are drawn every 10 seconds.
 */
function shareAsReader(
  browser: Browser,
  geolocation: typeof LIBRARY
): Promise<Page> {
  return share(browser, 'reader@uabc.edu.mx', geolocation, 1000);
}

async function tapFigureBelow(label: Locator): Promise<void> {
  await expect(label).toBeVisible();
  const box = (await label.boundingBox())!;
  await label.page().mouse.click(box.x + box.width / 2, box.y + box.height + 6);
}

/** The touch area can be taller than the button. */
async function expectTouchHeight(
  button: Locator,
  height: number
): Promise<void> {
  const touched = await button.evaluate((element, distance) => {
    const { left, top, height } = element.getBoundingClientRect();
    return [-1, 1].every((side) =>
      element.contains(
        document.elementFromPoint(
          left + 8,
          top + height / 2 + side * (distance / 2 - 1)
        )
      )
    );
  }, height);
  expect(touched).toBe(true);
}

test('a person reads and reports the note of another figure', async ({
  browser,
}) => {
  const author = await share(browser, 'ana@uabc.edu.mx', LIBRARY);
  const noteInput = author.getByLabel('Tu nota');

  await noteInput.fill('entra a https://example.com');
  await author.getByRole('button', { name: 'Publicar nota' }).click();
  await expect(author.getByRole('alert')).toContainText('enlaces');
  await noteInput.fill('Estoy en la <b>biblioteca</b>');
  await author.getByRole('button', { name: 'Publicar nota' }).click();

  const reader = await shareAsReader(browser, SOUTH);
  await author
    .context()
    .setGeolocation({ ...LIBRARY, latitude: LIBRARY.latitude + 0.00002 });
  const inLibrary = reader.getByRole('button', { name: 'Leer nota' });
  const card = reader.locator('#person-card-root article');
  await inLibrary.click();
  await expect(card).toContainText('Cimarrón anónimo');
  await expect(card).toContainText('Estoy en la <b>biblioteca</b>');

  await reader.getByRole('button', { name: '¿Dónde estoy?' }).click();
  await expect(async () => {
    try {
      await expect(reader.locator('#toast-box')).toContainText(
        'Cualquier persona con cuenta de la UABC puede verte',
        { timeout: 2000 }
      );
    } catch (error) {
      await reader.context().setGeolocation(SOUTH);
      throw error;
    }
  }).toPass({ timeout: 30_000 });
  await expect(inLibrary).toBeVisible();
  await expect(card).toBeVisible();

  await card.getByRole('button', { name: 'Reportar nota' }).click();
  await expect(card).toBeHidden();
  await expect(inLibrary).toBeHidden();
  await expect(author.getByRole('button', { name: 'Leer nota' })).toBeVisible();
});

test('the note clouds over a figure and a building stay visible', async ({
  browser,
}) => {
  const outside = await share(browser, 'ana@uabc.edu.mx', PLAZA);
  const inside = await share(browser, 'eva@uabc.edu.mx', LIBRARY);
  for (const author of [outside, inside]) {
    await author.getByLabel('Tu nota').fill('Hola');
    await author.getByRole('button', { name: 'Publicar nota' }).click();
  }

  const reader = await shareAsReader(browser, SOUTH);
  const clouds = reader.locator('.note-bubble').filter({ visible: true });
  await expect(clouds).toHaveCount(2);
  // Long enough to notice a cloud that comes and goes
  for (let second = 0; second < 10; second++) {
    await reader.waitForTimeout(1000);
    expect(await clouds.count()).toBe(2);
  }
});

test('an open note closes when its author stops sharing', async ({
  browser,
}) => {
  const author = await share(browser, 'ana@uabc.edu.mx', PLAZA);
  await author.getByLabel('Tu nota').fill('Hola');
  await author.getByRole('button', { name: 'Publicar nota' }).click();

  const reader = await shareAsReader(browser, LIBRARY);
  await author
    .context()
    .setGeolocation({ ...PLAZA, latitude: PLAZA.latitude + 0.00002 });
  const card = reader.locator('#person-card-root article');
  await tapFigureBelow(reader.locator('.presence-label .note-bubble'));
  await expect(card).toContainText('Hola');

  await stopButton(author).click();
  await expect(card).toBeHidden();
});

test('a person without a note has a profile that says so', async ({
  browser,
}) => {
  const author = await share(browser, 'ana@uabc.edu.mx', LIBRARY);
  await author.getByRole('switch', { name: 'Mostrar mi nombre' }).click();

  const reader = await shareAsReader(browser, SOUTH);
  await reader.getByRole('button', { name: 'Ver a ana' }).click();
  const profile = reader.locator('#person-card-root article');
  await expect(profile.getByRole('heading')).toHaveText('ana');
  await expect(profile).toContainText('Sin nota');
  await expect(profile.getByRole('button', { name: /Reportar/ })).toBeHidden();
});

test('the people in one building share a card that leads to every note', async ({
  browser,
}) => {
  const ana = await share(browser, 'ana@uabc.edu.mx', LIBRARY);
  const eva = await share(browser, '<b>eva<@uabc.edu.mx', LIBRARY);
  for (const [page, note] of [
    [ana, 'Nota de Ana'],
    [eva, 'Nota de Eva'],
  ] as const) {
    await page.getByLabel('Tu nota').fill(note);
    await page.getByRole('button', { name: 'Publicar nota' }).click();
  }
  await eva.getByRole('switch', { name: 'Mostrar mi nombre' }).click();

  const reader = await shareAsReader(browser, SOUTH);
  const summary = reader.getByRole('button', { name: '<b>eva< y 1 más' });
  const clouds = reader.locator('.building-people .note-bubble');
  await expect(clouds).toHaveCount(1);
  await expectTouchHeight(summary, 44);
  await summary.click();
  await expect(clouds).toHaveCount(0);
  await expect(
    reader.getByRole('button', { name: /^Leer nota de/ }).locator('svg')
  ).toHaveCount(2);
  const profile = reader.locator('#person-card-root article');
  await reader.getByRole('button', { name: 'Leer nota de <b>eva<' }).click();
  await expect(profile.getByRole('heading')).toHaveText('<b>eva<');
  await expect(profile).toContainText('Nota de Eva');
  await reader
    .getByRole('button', { name: 'Leer nota de Cimarrón anónimo' })
    .click();
  await expect(profile.getByRole('heading')).toHaveText('Cimarrón anónimo');
  await expect(profile).toContainText('Nota de Ana');
});
