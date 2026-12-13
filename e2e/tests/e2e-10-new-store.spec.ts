import { expect, test } from '@playwright/test';

import { eventually, NodeApi } from '../support/api';
import { centralAdmin, createProduct } from '../support/catalog';
import { admin, nodes } from '../support/env';
import { t } from '../support/i18n';
import { selectOptionContaining, signInAsAdmin } from '../support/pages';
import { stack } from '../support/stack';

/**
 * E2E-10 (new store), stage 2 test plan in docs/plan.md: a store that was just installed (node 3, from
 * e2e/compose.store3.yml) asks to connect, the central node approves it on screen and the store receives the catalog.
 */
test('E2E-10: a new store asks to connect, the central node approves it and the store receives the catalog', async ({ browser }) => {
  test.setTimeout(300_000);

  // What the administrator has before: the store's branch, their own access to it and a product in the catalog.
  const central = await centralAdmin();
  const countryId = (await central.get<{ content: { id: number }[] }>('/api/v1/countries')).content[0].id;
  const branch = await central.post<{ id: number }>('/api/v1/branches', {
    code: 'TDA3', name: 'Tienda 3', countryId, allowNegativeStock: true, active: true,
  });
  const me = await central.get<{ id: number }>('/api/v1/me');
  const { store1, store2 } = stack().branches;
  await central.put(`/api/v1/users/${me.id}/branches`, { branchIds: [store1, store2, branch.id] });
  const product = await createProduct(central, '99.00');
  await central.dispose();

  const page = await browser.newPage();
  await signInAsAdmin(page, nodes.central.web);

  await test.step('the request of store 3 waits on the central node', async () => {
    await page.goto(`${nodes.central.web}/stores/connection-requests`);
    await page.locator('#request-filter-node').fill('3');
    const row = page.getByRole('row').filter({ hasText: t('connection.requests.status.PENDING') });
    await expect(async () => {
      await page.reload();
      await expect(row.first()).toBeVisible({ timeout: 3_000 });
    }).toPass({ timeout: 90_000, intervals: [3_000] });
  });

  await test.step('the administrator approves it for branch TDA3', async () => {
    const row = page.getByRole('row').filter({ hasText: t('connection.requests.status.PENDING') }).first();
    await row.getByRole('button', { name: t('connection.requests.approve'), exact: true }).click();
    await selectOptionContaining(page, 'request-approve-branch', 'TDA3');
    await page.getByRole('button', { name: t('connection.requests.confirmApprove') }).click();
    await expect(page.getByRole('row').filter({ hasText: t('connection.requests.status.PENDING') })).toHaveCount(0);
  });

  await test.step('the administrator can sign in on store 3', async () => {
    const store = await NodeApi.open(nodes.store3.api);
    await eventually(() => store.signIn(admin.username), 120_000, 'the administrator on store 3');
    await store.dispose();
  });

  await test.step('store 3 has the catalog, including the product created before it connected', async () => {
    const store = await browser.newPage();
    await signInAsAdmin(store, nodes.store3.web);
    await expect(async () => {
      await store.goto(`${nodes.store3.web}/catalog/products`);
      await store.locator('#product-search').fill(product.sku);
      await expect(store.getByRole('row').filter({ hasText: product.sku })).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 60_000, intervals: [3_000] });
    await expect(store.getByRole('row').filter({ hasText: product.sku })).toContainText(product.name);
  });
});
