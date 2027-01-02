import { expect, type Locator, type Page } from '@playwright/test';

export const panel = (page: Page): Locator => page.locator('#panel');
export const controls = (page: Page): Locator => page.getByRole('toolbar');
export const results = (page: Page): Locator =>
  page.locator('#search-panel-root .building-item');
export const card = (page: Page): Locator =>
  page.getByRole('article', { name: /^Detalles de/ });
export const guide = (page: Page): Locator =>
  page.getByRole('region', { name: 'Navegación' });
/** The step before the first navigation. */
export const notice = (page: Page): Locator =>
  page.getByRole('region', { name: /^Cómo llegar a/ });
/** Returns to the navigation from another step. */
export const returnStrip = (page: Page): Locator =>
  page.getByRole('button', { name: /^Navegando a/ });

export const selectedLabel = (page: Page): Locator =>
  page.locator('.campus-label-pill.is-selected');

/** Its text ends with how many people share once there is a connection. */
export const peopleButton = (page: Page): Locator =>
  page.locator('#btn-people');

export const searchField = (page: Page): Locator =>
  page.getByRole('searchbox', { name: /^Buscar edificio/ });
export const showAllButton = (page: Page): Locator =>
  page.getByRole('button', { name: 'Ver los 48 edificios' });

/** The list has its buildings even while another step hides it. */
export async function waitForBuildings(page: Page): Promise<void> {
  await expect(results(page)).not.toHaveCount(0);
}

export async function chooseBuilding(page: Page, name: string): Promise<void> {
  await searchField(page).fill(name);
  await page
    .locator('#search-panel-root')
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .click();
}

export async function startNavigation(page: Page, name: string): Promise<void> {
  await chooseBuilding(page, name);
  await page.getByRole('button', { name: 'Cómo llegar' }).click();
  await notice(page).getByRole('button', { name: 'Aceptar' }).click();
}

export async function searchFromGuide(page: Page): Promise<void> {
  await guide(page)
    .getByRole('button', { name: 'Buscar otro edificio' })
    .click();
}

/** A touch would stop the view while it moves, or land on another building. */
export async function waitForStillView(label: Locator): Promise<void> {
  await expect(async () => {
    const before = await label.boundingBox();
    await label.page().waitForTimeout(700);
    // On a slow computer, that time can pass without a new frame
    await label.evaluate(async () => {
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame);
    });
    expect(before).not.toBeNull();
    expect(await label.boundingBox()).toEqual(before);
  }).toPass();
}

/** On a phone, from the middle of the map above the panel, whose height changes. */
export async function positionInView(
  label: Locator
): Promise<{ x: number; y: number }> {
  const { x, y } = (await label.boundingBox())!;
  const { y: freeHeight } = (await panel(label.page()).boundingBox())!;
  return { x, y: y - freeHeight / 2 };
}

export interface Edges {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export async function edgesOf(locator: Locator): Promise<Edges> {
  const { x, y, width, height } = (await locator.boundingBox())!;
  return { left: x, right: x + width, top: y, bottom: y + height };
}

export async function expectApart(a: Locator, b: Locator): Promise<void> {
  await expect(async () => {
    const [boxA, boxB] = [(await a.boundingBox())!, (await b.boundingBox())!];
    const isApart =
      boxA.x + boxA.width <= boxB.x ||
      boxB.x + boxB.width <= boxA.x ||
      boxA.y + boxA.height <= boxB.y ||
      boxB.y + boxB.height <= boxA.y;
    expect(isApart).toBe(true);
  }).toPass({ timeout: 15_000 });
}
