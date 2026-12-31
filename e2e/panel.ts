import { expect, type Locator, type Page } from '@playwright/test';

export const panel = (page: Page): Locator => page.locator('#panel');
export const results = (page: Page): Locator =>
  page.locator('#search-panel-root .building-item');
export const card = (page: Page): Locator =>
  page.getByRole('article', { name: /^Detalles de/ });
export const guide = (page: Page): Locator =>
  page.getByRole('region', { name: 'Navegación' });
/** Returns to the navigation from another step. */
export const returnStrip = (page: Page): Locator =>
  page.getByRole('button', { name: /^Navegando a/ });

/** Its text ends with how many people share once there is a connection. */
export const peopleButton = (page: Page): Locator =>
  page.locator('#btn-people');

/** The list has its buildings even while another step hides it. */
export async function waitForBuildings(page: Page): Promise<void> {
  await expect(results(page)).not.toHaveCount(0);
}

export async function chooseBuilding(page: Page, name: string): Promise<void> {
  await page.getByRole('searchbox', { name: /^Buscar edificio/ }).fill(name);
  await page
    .locator('#search-panel-root')
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .click();
}

export async function startNavigation(page: Page, name: string): Promise<void> {
  await chooseBuilding(page, name);
  await page.getByRole('button', { name: 'Cómo llegar' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Aceptar' })
    .click();
}

export async function searchFromGuide(page: Page): Promise<void> {
  await guide(page)
    .getByRole('button', { name: 'Buscar otro edificio' })
    .click();
}
