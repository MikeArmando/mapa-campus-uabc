import { expect, test, type Locator, type Page } from '@playwright/test';
import { card, panel, results, searchField, showAllButton } from './panel';

/** The panel leaves the upper half of the screen to the map. */
async function expectMapUncovered(page: Page): Promise<void> {
  await expect(results(page).first()).toBeHidden();
  const { y } = (await panel(page).boundingBox())!;
  expect(y).toBeGreaterThan(page.viewportSize()!.height / 2);
}

async function chooseFromCategory(page: Page): Promise<void> {
  await page.goto('/');
  await showAllButton(page).click();
  await page
    .getByRole('button', { name: 'Administración', exact: true })
    .click();
  await results(page).filter({ hasText: 'E30' }).click();
  await expect(card(page)).toBeVisible();
}

test('choosing with the keyboard keeps the focus', async ({ page }) => {
  await page.goto('/');
  await showAllButton(page).press('Enter');
  const category = page.getByRole('button', {
    name: 'Administración',
    exact: true,
  });
  await category.press('Enter');
  await expect(results(page)).toHaveCount(5);
  await expect(category).toBeFocused();

  await results(page).first().press('Enter');
  await expect(card(page).getByRole('heading')).toBeFocused();
});

test('copying the link of a building says so', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/?building=b-42');
  await card(page).getByRole('button', { name: 'Copiar enlace' }).click();
  await expect(page.locator('#toast-box')).toHaveText('Enlace copiado.');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(link).search).toBe('?building=b-42');
});

test('a result shows the name of the building once', async ({ page }) => {
  await page.goto('/');
  await searchField(page).fill('biblioteca');
  await expect(results(page).locator('.building-item-title')).toHaveText([
    'Biblioteca Central',
  ]);
});

test('a result shows the drawing of its category', async ({ page }) => {
  await page.goto('/');
  await searchField(page).fill('biblioteca central');
  await expect(results(page)).toHaveCount(1);
  await expect(results(page)).toHaveAccessibleName(
    /^Biblioteca Central\s*Biblioteca$/
  );
  await expect(results(page).locator('svg')).toBeVisible();
});

for (const [name, viewport] of Object.entries({
  'a phone': { width: 390, height: 844 },
  'a desktop': { width: 1280, height: 720 },
})) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport });

    test('a filter can be touched in an area 44 px tall', async ({ page }) => {
      await page.goto('/');
      await showAllButton(page).click();
      const all = page.getByRole('button', { name: 'Todos', exact: true });
      const category = page.getByRole('button', { name: 'Aulas', exact: true });
      const { x, y, width, height } = (await category.boundingBox())!;
      const [centerX, centerY] = [x + width / 2, y + height / 2];
      for (const edge of [-21, 21]) {
        await all.click();
        await page.mouse.click(centerX, centerY + edge);
        await expect(category).toHaveAttribute('aria-pressed', 'true');
      }
    });
  });
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('choosing a building from a category uncovers the map', async ({
    page,
  }) => {
    await chooseFromCategory(page);
    await expectMapUncovered(page);
  });

  test('a direct link to a building opens with the map uncovered', async ({
    page,
  }) => {
    await page.goto('/?building=b-42');
    await expect(card(page)).toBeVisible();
    await expectMapUncovered(page);
  });

  test('the category is still applied after going back', async ({ page }) => {
    await chooseFromCategory(page);
    await page.getByRole('button', { name: 'Volver a los resultados' }).click();
    await expect(results(page).first()).toBeVisible();
    await expect(results(page)).toHaveCount(5);
    await expect(results(page).first()).toContainText('E30 (Sorteos)');
  });
});

test.describe('on the smallest phone', () => {
  test.use({ viewport: { width: 320, height: 568 } });

  test('the first result is in view after a search', async ({ page }) => {
    await page.goto('/');
    await searchField(page).fill('dirección');
    await expect(results(page)).toHaveCount(3);
    await expect(results(page).first()).toBeInViewport({ ratio: 1 });
  });

  test('a category from the end of the row stays in view', async ({ page }) => {
    await page.goto('/');
    await showAllButton(page).click();
    const last = page.getByRole('button', {
      name: 'Administración',
      exact: true,
    });
    await expect(last).not.toBeInViewport({ ratio: 1 });
    await last.press('Enter');
    await expect(last).toBeInViewport({ ratio: 1 });
    await expect(last).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('on a small phone', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  // E55 has one of the longest cards
  test('the chosen building is above its card', async ({ page }) => {
    await page.goto('/');
    await searchField(page).fill('E55');
    await results(page).first().click();
    const label = page
      .locator('#labels-container')
      .getByText('E55', { exact: true });
    const gap = async () => {
      const [labelBox, cardBox] = await Promise.all([
        label.boundingBox(),
        card(page).boundingBox(),
      ]);
      if (!labelBox || !cardBox) return null;
      return cardBox.y - (labelBox.y + labelBox.height);
    };
    await expect.poll(gap).toBeGreaterThan(40);
  });
});

test.describe('on a phone on its side', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  // E55 has one of the longest cards
  test('the whole card fits on the screen', async ({ page }) => {
    await page.goto('/');
    await searchField(page).fill('E55');
    await results(page).first().click();
    const title = card(page).getByRole('heading', { name: 'E55' });
    const closeButton = card(page).getByRole('button', {
      name: 'Cerrar ficha del edificio',
    });
    await expect(title).toBeInViewport({ ratio: 1 });
    await expect(closeButton).toBeInViewport({ ratio: 1 });
    for (const name of ['Cómo llegar', 'Copiar enlace', 'Centrar']) {
      await expect(card(page).getByRole('button', { name })).toBeInViewport({
        ratio: 1,
      });
    }

    // The close button marks the edge of the content
    const rightEdge = async (button: Locator): Promise<number> => {
      const { x, width } = (await button.boundingBox())!;
      return x + width;
    };
    const centerButton = card(page).getByRole('button', { name: 'Centrar' });
    expect(await rightEdge(centerButton)).toBeLessThanOrEqual(
      (await rightEdge(closeButton)) + 0.5
    );
  });
});
