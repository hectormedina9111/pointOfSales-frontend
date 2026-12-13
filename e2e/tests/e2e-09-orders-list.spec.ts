import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { NodeApi } from '../support/api';
import { awaitInStore, centralAdmin, createProduct, createRegister } from '../support/catalog';
import { admin, nodes } from '../support/env';
import { t } from '../support/i18n';
import { signInAsAdmin } from '../support/pages';
import { stack } from '../support/stack';

/** Totals no other test uses, so the amount filters find only this test's orders. */
const SINGLE = '23.17';
const DOUBLE = '46.34';
const SINGLES = 12;

/**
 * E2E-09 (orders list), stage 2 test plan in docs/plan.md: on store 2, the list of orders is filtered, paged and an
 * order's detail is opened. The orders are made beforehand through the store API, as a day of sales would leave them.
 */
test('E2E-09: the orders list filters, pages and opens the detail of an order', async ({ page }) => {
  test.setTimeout(240_000);
  const central = await centralAdmin();
  const product = await createProduct(central, SINGLE);
  const register = await createRegister(central, stack().branches.store2);
  await central.dispose();
  await awaitInStore(nodes.store2.api, product, register);

  const store = await NodeApi.open(nodes.store2.api);
  await store.signIn(admin.username);
  // The administrator may still have a session open from another test on this store; the sales go into it then.
  if (!(await store.exists('/api/v1/cash-sessions/current'))) {
    await store.post('/api/v1/cash-sessions', { cashRegisterId: register.id, openingAmount: 0 });
  }
  const sell = (quantity: number, amount: string) =>
    store.post('/api/v1/sales', {
      lines: [{ productId: product.id, quantity }],
      payments: [{ paymentMethodCode: 'CASH', amount, amountReceived: amount }],
      idempotencyKey: randomUUID(),
    });
  for (let i = 0; i < SINGLES; i++) {
    await sell(1, SINGLE);
  }
  await sell(2, DOUBLE);
  await store.dispose();

  await signInAsAdmin(page, nodes.store2.web);

  await test.step(`filtering by a total of ${SINGLE} finds the ${SINGLES} orders, and the filter is in the address`, async () => {
    await page.goto(`${nodes.store2.web}/sales`);
    await page.locator('#order-filter-min').fill(SINGLE);
    await page.locator('#order-filter-max').fill(SINGLE);
    await expect(page.getByTestId('orders-total')).toHaveText(t('sales.list.count').replace('{count}', String(SINGLES)));
    await expect(page).toHaveURL(new RegExp(`minTotal=${SINGLE}`));
  });

  await test.step('with 10 rows per page, the second page has the other 2', async () => {
    await page.locator('#pagination-size').selectOption('10');
    await expect(page.locator('tbody tr')).toHaveCount(10);
    await page.locator('ngb-pagination').getByRole('link', { name: '2', exact: true }).click();
    await expect(page.locator('tbody tr')).toHaveCount(SINGLES - 10);
  });

  await test.step('reloading the address keeps the filter', async () => {
    await page.reload();
    await expect(page.locator('#order-filter-min')).toHaveValue(SINGLE);
    await expect(page.getByTestId('orders-total')).toHaveText(t('sales.list.count').replace('{count}', String(SINGLES)));
  });

  await test.step(`filtering by ${DOUBLE} finds one order, whose detail shows its 2 units`, async () => {
    await page.locator('#order-filter-max').fill(DOUBLE);
    await page.locator('#order-filter-min').fill(DOUBLE);
    await expect(page.getByTestId('orders-total')).toHaveText(t('sales.list.count').replace('{count}', '1'));
    await page.locator('tbody tr').first().getByRole('link').click();
    await expect(page).toHaveURL(/\/sales\/orders\/\d+$/);
    await expect(page.getByRole('heading', { name: t('sales.list.detail.title') })).toBeVisible();
    const line = page.getByRole('row').filter({ hasText: product.sku });
    await expect(line).toContainText('2');
  });
});
