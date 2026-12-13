import { expect, test } from '@playwright/test';

import { awaitInStore, centralAdmin, createProduct, createRegister } from '../support/catalog';
import { admin, nodes } from '../support/env';
import { t } from '../support/i18n';
import { LoginPage, money } from '../support/pages';
import { addPayment, fillCashOrder, openCashSession } from '../support/sale';
import { stack } from '../support/stack';
import { createStoreUser } from '../support/users';

/**
 * E2E-04 (price change with authorization), stage 2 test plan in docs/plan.md: a cashier changes a price on store 1;
 * saving the order asks for a manager, the cashier's own credentials are not enough, and a manager's are.
 */
test('E2E-04: a price changed by a cashier needs a manager to authorize it', async ({ page }) => {
  test.setTimeout(300_000);
  const central = await centralAdmin();
  const branchId = stack().branches.store1;
  const product = await createProduct(central, '115.00');
  const register = await createRegister(central, branchId);
  await awaitInStore(nodes.store1.api, product, register);
  const cashier = await createStoreUser(central, 'CASHIER', branchId, nodes.store1.api);
  const manager = await createStoreUser(central, 'MANAGER', branchId, nodes.store1.api);
  await central.dispose();

  await test.step('the cashier signs in on store 1 and opens the cash session', async () => {
    const login = new LoginPage(page);
    await login.open(nodes.store1.web);
    await login.signIn(cashier.username, admin.password);
    await expect(page.locator('#user-menu-button')).toBeVisible();
    await openCashSession(page, nodes.store1.web, register.name, '0.00');
  });

  await test.step('the cashier sells at 100.00 instead of 115.00 and is told a manager must authorize it', async () => {
    await fillCashOrder(page, nodes.store1.web, [{ sku: product.sku, quantity: 1, unitPrice: '100.00' }]);
    await expect(page.getByText(t('sales.order.summary.priceAuthorizationNote'))).toBeVisible();
  });

  const authorize = async (username: string) => {
    await page.getByRole('button', { name: t('sales.order.save') }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(t('sales.pos.authorization.priceIntro'));
    await dialog.locator('#manager-username').fill(username);
    await dialog.locator('#manager-password').fill(admin.password);
    await dialog.getByRole('button', { name: t('sales.pos.authorization.submit') }).click();
  };

  await test.step("the cashier's own credentials do not authorize it", async () => {
    await authorize(cashier.username);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page).toHaveURL(/\/sales\/pos/);
  });

  await test.step("a manager's credentials do, and the sale is charged at 100.00", async () => {
    await authorize(manager.username);
    await expect(page).toHaveURL(/\/sales\/checkout\/\d+/);
    await expect(page.getByTestId('checkout-total')).toContainText(money('100.00'));
    await addPayment(page, { method: 'Efectivo', amount: '100.00', received: '100.00' });
    await page.getByRole('button', { name: t('sales.checkout.confirm') }).click();
    await expect(page).toHaveURL(/\/sales\/tickets\/(\d+)/);
  });

  await test.step('the order keeps both prices', async () => {
    const saleId = page.url().split('/').pop();
    await page.goto(`${nodes.store1.web}/sales/orders/${saleId}`);
    const row = page.getByRole('row').filter({ hasText: product.sku });
    // Cell by cell: the row's text runs the amounts together.
    await expect(row.getByRole('cell').filter({ hasText: money('115.00') }).first()).toBeVisible();
    await expect(row.getByRole('cell').filter({ hasText: money('100.00') }).first()).toBeVisible();
  });
});
