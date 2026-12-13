import { expect, test } from '@playwright/test';

import { NodeApi } from '../support/api';
import { awaitInStore, centralAdmin, createProduct, createRegister } from '../support/catalog';
import { admin, nodes } from '../support/env';
import { t } from '../support/i18n';
import { setOutage } from '../support/outage';
import { signInAsAdmin } from '../support/pages';
import { addPayment, makeCashOrder, openCashSession } from '../support/sale';
import { stack } from '../support/stack';

/**
 * E2E-07 (sale without internet), stage 2 test plan in docs/plan.md: store 1 loses its connection to the central node,
 * still sells, and the sale reaches the central node once the connection is back.
 */
test('E2E-07: a store sells without internet and the sale reaches the central node when it comes back', async ({ browser }) => {
  test.setTimeout(300_000);
  const central = await centralAdmin();
  const product = await createProduct(central, '57.50');
  const register = await createRegister(central, stack().branches.store1);
  await awaitInStore(nodes.store1.api, product, register);

  const store1 = await browser.newPage();
  await signInAsAdmin(store1, nodes.store1.web);
  let receipt = '';

  try {
    await test.step('store 1 loses its internet', async () => {
      await setOutage('store1', true);
    });

    await test.step('store 1 still opens the cash session and sells', async () => {
      await openCashSession(store1, nodes.store1.web, register.name, '0.00');
      await makeCashOrder(store1, nodes.store1.web, [{ sku: product.sku, quantity: 2 }]);
      await addPayment(store1, { method: 'Efectivo', amount: '115.00', received: '115.00' });
      await store1.getByRole('button', { name: t('sales.checkout.confirm') }).click();
      await expect(store1).toHaveURL(/\/sales\/tickets\/\d+/);

      const storeApi = await NodeApi.open(nodes.store1.api);
      await storeApi.signIn(admin.username);
      const saleId = Number(store1.url().split('/').pop());
      receipt = (await storeApi.get<{ receiptNumber: string }>(`/api/v1/sales/${saleId}`)).receiptNumber;
      await storeApi.dispose();
      await expect(store1.locator('main')).toContainText(receipt);
    });

    await test.step('while it is offline, the central node does not have the sale', async () => {
      // Several upload cycles of the store go by without reaching the central node.
      await store1.waitForTimeout(15_000);
      const found = await central.get<{ totalElements: number }>(`/api/v1/sales?search=${receipt}`);
      expect(found.totalElements).toBe(0);
    });
  } finally {
    await setOutage('store1', false);
  }

  await test.step('back online, the sale shows up in the central list of orders', async () => {
    const centralPage = await browser.newPage();
    await signInAsAdmin(centralPage, nodes.central.web);
    await expect(async () => {
      await centralPage.goto(`${nodes.central.web}/sales?search=${encodeURIComponent(receipt)}`);
      await expect(centralPage.locator('tbody')).toContainText(receipt, { timeout: 5_000 });
    }).toPass({ timeout: 120_000, intervals: [5_000] });
  });
  await central.dispose();
});
