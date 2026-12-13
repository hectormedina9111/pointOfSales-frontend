import { expect, Page, test } from '@playwright/test';

import { unique } from '../support/api';
import { awaitInStore, centralAdmin, createProduct, createRegister } from '../support/catalog';
import { nodes } from '../support/env';
import { t } from '../support/i18n';
import { selectOptionContaining, signInAsAdmin } from '../support/pages';
import { addPayment, openCashSession } from '../support/sale';
import { stack } from '../support/stack';

/** Picks a product in the shared product picker: types its SKU and clicks the result. */
async function pickProduct(page: Page, inputId: string, sku: string): Promise<void> {
  await page.locator(`#${inputId}`).fill(sku);
  await page.locator('.dropdown-menu button', { hasText: sku }).first().click();
}

/** Opens the serial list of a line and picks one serial from it. */
async function pickSerial(page: Page, serial: string): Promise<void> {
  await page.getByRole('button', { name: t('serials.input.pick') }).click();
  await page.getByRole('button', { name: new RegExp(serial) }).click();
  await expect(page.getByTestId('serial-chips')).toContainText(serial);
}

/**
 * E2E-08 (equipment and serials), stage 2 test plan in docs/plan.md: store 1 enters three units with their serial and
 * characteristics, sells one picking its serial from the list, and transfers another to store 2, which receives it.
 */
test('E2E-08: equipment enters with serials, is sold by picking its serial and moves to the other store', async ({ browser }) => {
  test.setTimeout(360_000);
  const central = await centralAdmin();
  const category = await central.post<{ id: number }>('/api/v1/categories', { name: unique('Teléfonos') });
  await central.post(`/api/v1/categories/${category.id}/attributes`, {
    code: 'COLOR', name: 'Color', dataType: 'LIST', options: ['Negro', 'Blanco'], required: true,
  });
  const product = await createProduct(central, '4600.00', {
    categoryId: category.id, serialMode: 'LIST', tracksInventory: true,
  });
  const register = await createRegister(central, stack().branches.store1);
  await central.dispose();
  await awaitInStore(nodes.store1.api, product, register);
  await awaitInStore(nodes.store2.api, product);

  const prefix = unique('SN').toUpperCase();
  const [sold, moved, kept] = [`${prefix}-1`, `${prefix}-2`, `${prefix}-3`];
  const store1 = await browser.newPage();
  await signInAsAdmin(store1, nodes.store1.web);

  await test.step('store 1 enters three units, each with its serial and color', async () => {
    await store1.goto(`${nodes.store1.web}/inventory/equipment-loads/new`);
    await pickProduct(store1, 'load-product-search', product.sku);
    await store1.locator('#load-unit-cost').fill('3000.00');
    await store1.getByRole('button', { name: t('stepper.next') }).click();
    for (const serial of [sold, moved, kept]) {
      await store1.locator('#load-scan').fill(serial);
      await store1.locator('#load-scan').press('Enter');
    }
    const colors = store1.getByRole('combobox', { name: 'Color' });
    await expect(colors).toHaveCount(3);
    for (let i = 0; i < 3; i++) {
      await colors.nth(i).selectOption(i === 1 ? 'Blanco' : 'Negro');
    }
    await store1.getByRole('button', { name: t('stepper.next') }).click();
    await expect(store1.getByTestId('equipment-summary-count')).toContainText('3');
    await store1.getByRole('button', { name: t('equipment.load.register') }).click();
    await expect(store1).toHaveURL(/\/inventory\/documents\/\d+/);
  });

  await test.step('a sale picks its serial from the list of available units', async () => {
    await openCashSession(store1, nodes.store1.web, register.name, '0.00');
    await store1.goto(`${nodes.store1.web}/sales/pos`);
    await store1.getByRole('button', { name: t('sales.order.customer.finalConsumer'), exact: true }).click();
    await store1.getByRole('button', { name: t('stepper.next') }).click();
    await store1.locator('#order-type-cash').check();
    await store1.getByRole('button', { name: t('stepper.next') }).click();
    await store1.locator('#order-product-search').fill(product.sku);
    await store1.locator('#order-product-search').press('Enter');
    await store1.getByRole('button', { name: new RegExp(product.sku) }).first().click();
    await pickSerial(store1, sold);
    await store1.getByRole('button', { name: t('stepper.next') }).click();
    await store1.getByRole('button', { name: t('sales.order.save') }).click();
    await expect(store1).toHaveURL(/\/sales\/checkout\/\d+/);
    await addPayment(store1, { method: 'Efectivo', amount: '4600.00', received: '4600.00' });
    await store1.getByRole('button', { name: t('sales.checkout.confirm') }).click();
    await expect(store1).toHaveURL(/\/sales\/tickets\/\d+/);
    await expect(store1.locator('main')).toContainText(sold);
  });

  let transferUrl = '';
  await test.step('store 1 sends another unit to store 2', async () => {
    await store1.goto(`${nodes.store1.web}/inventory/transfers/new`);
    await selectOptionContaining(store1, 'transfer-destination', 'TDA2');
    await store1.getByRole('button', { name: t('stepper.next') }).click();
    await pickProduct(store1, 'transfer-product-search', product.sku);
    await pickSerial(store1, moved);
    // The sold unit is no longer available to send.
    await store1.getByRole('button', { name: t('serials.input.pick') }).click();
    await expect(store1.getByRole('button', { name: new RegExp(sold) })).toHaveCount(0);
    await store1.getByRole('button', { name: t('stepper.next') }).click();
    await store1.getByRole('button', { name: t('inventory.transfers.send') }).click();
    await expect(store1).toHaveURL(/\/inventory\/transfers\/\d+$/);
    transferUrl = new URL(store1.url()).pathname;
  });

  await test.step('store 2 receives it once the transfer arrives through the central node', async () => {
    const store2 = await browser.newPage();
    await signInAsAdmin(store2, nodes.store2.web);
    const receive = store2.getByRole('link', { name: t('inventory.transfers.detail.receive') });
    await expect(async () => {
      await store2.goto(`${nodes.store2.web}${transferUrl}`);
      await expect(receive).toBeVisible({ timeout: 5_000 });
    }).toPass({ timeout: 120_000, intervals: [5_000] });
    await receive.click();
    await store2.getByLabel(moved).check();
    await expect(store2.getByTestId('receive-complete')).toBeVisible();
    await store2.getByRole('button', { name: t('inventory.transfers.receive.confirm') }).click();
    await expect(store2).toHaveURL(new RegExp(`${transferUrl}$`));
    await expect(store2.getByTestId('transfer-status')).toHaveText(t('inventory.transfers.status.RECEIVED'));
  });
});
