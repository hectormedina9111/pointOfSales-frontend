import { expect, Page, test } from '@playwright/test';

import { unique } from '../support/api';
import { nodes } from '../support/env';
import { t } from '../support/i18n';
import { selectOptionContaining, signInAsAdmin } from '../support/pages';

/**
 * E2E-02 (visible replication), stage 2 test plan in docs/plan.md: a product created on the central node shows up in
 * store 1 and in store 2 in less than a minute, with no one doing anything on the stores.
 */
test('E2E-02: a product created on the central node appears in both stores within a minute', async ({ browser }) => {
  const sku = unique('E2E-');
  const name = `Producto replicado ${sku}`;

  await test.step('the administrator creates the product on the central node, step by step', async () => {
    const page = await browser.newPage();
    await signInAsAdmin(page, nodes.central.web);
    await page.goto(`${nodes.central.web}/catalog/products`);
    await page.getByRole('button', { name: t('catalog.products.new') }).click();

    await page.locator('#product-sku').fill(sku);
    await page.locator('#product-name').fill(name);
    await next(page);
    await page.locator('#product-unit').selectOption({ index: 1 });
    await selectOptionContaining(page, 'product-tax', '15');
    await next(page);
    await page.locator('#product-sale-price').fill('115.00');
    await page.locator('#product-cost').fill('50.00');
    await next(page);
    await next(page);
    await page.getByRole('button', { name: t('common.save') }).click();

    await expect(rowOf(page, sku)).toBeVisible();
    await page.close();
  });

  for (const [label, store] of [['store 1', nodes.store1], ['store 2', nodes.store2]] as const) {
    await test.step(`it appears in ${label} in less than a minute`, async () => {
      const page = await browser.newPage();
      await signInAsAdmin(page, store.web);
      await expect(async () => {
        await page.goto(`${store.web}/catalog/products`);
        await page.locator('#product-search').fill(sku);
        await expect(rowOf(page, sku)).toBeVisible({ timeout: 2_000 });
      }).toPass({ timeout: 60_000, intervals: [3_000] });
      await expect(rowOf(page, sku)).toContainText(name);
      await page.close();
    });
  }
});

async function next(page: Page): Promise<void> {
  await page.getByRole('button', { name: t('stepper.next') }).click();
}

function rowOf(page: Page, sku: string) {
  return page.getByRole('row').filter({ hasText: sku });
}
