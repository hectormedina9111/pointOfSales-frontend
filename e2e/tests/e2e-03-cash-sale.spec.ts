import { expect, test } from '@playwright/test';

import { awaitInStore, centralAdmin, createProduct, createRegister } from '../support/catalog';
import { nodes } from '../support/env';
import { t } from '../support/i18n';
import { money, signInAsAdmin } from '../support/pages';
import { addPayment, makeCashOrder, openCashSession } from '../support/sale';
import { stack } from '../support/stack';

/**
 * E2E-03 (cash sale), stage 2 test plan in docs/plan.md: on store 1, open the cash session, make the order step by step
 * (customer, type, products, summary), charge it with mixed payments and change, see the ticket, and close the cash
 * session with a count that matches.
 */
test('E2E-03: a cash sale from opening to closing the cash session', async ({ page }) => {
  test.setTimeout(180_000);
  const central = await centralAdmin();
  const product = await createProduct(central, '230.00');
  const register = await createRegister(central, stack().branches.store1);
  await central.dispose();
  await awaitInStore(nodes.store1.api, product, register);

  await signInAsAdmin(page, nodes.store1.web);

  await test.step('opens the cash session with 500.00', async () => {
    await openCashSession(page, nodes.store1.web, register.name, '500.00');
  });

  await test.step('makes the order: final consumer, cash, two units, summary', async () => {
    await makeCashOrder(page, nodes.store1.web, [{ sku: product.sku, quantity: 2 }]);
    await expect(page.getByTestId('checkout-total')).toContainText(money('460.00'));
  });

  await test.step('charges 200.00 by card and the rest in cash, receiving 300.00', async () => {
    await addPayment(page, { method: 'Tarjeta', amount: '200.00', reference: 'AUT-123', card: '4242' });
    await expect(page.getByTestId('pending-amount')).toContainText(money('260.00'));
    await addPayment(page, { method: 'Efectivo', amount: '260.00', received: '300.00' });
    await expect(page.getByTestId('pending-amount')).toContainText(money('0.00'));
    await expect(page.getByTestId('change-amount')).toContainText(money('40.00'));
    await page.getByRole('button', { name: t('sales.checkout.confirm') }).click();
  });

  await test.step('shows the ticket with its receipt number, total and change', async () => {
    await expect(page).toHaveURL(/\/sales\/tickets\/\d+/);
    const ticket = page.locator('main');
    await expect(ticket).toContainText(register.receiptPrefix);
    await expect(ticket).toContainText(money('460.00'));
    await expect(ticket).toContainText(money('40.00'));
    await expect(ticket).toContainText('4242');
  });

  await test.step('closes the cash session: the count matches what was charged', async () => {
    await page.goto(`${nodes.store1.web}/cash/session`);
    await page.getByRole('button', { name: t('cash.session.close.button') }).click();
    const dialog = page.getByRole('dialog');
    // One amount per active payment method, zero allowed; the fields appear once the expected amounts load.
    await expect(dialog.locator('#count-CASH')).toBeVisible();
    for (const input of await dialog.locator('input[id^="count-"]').all()) {
      await input.fill('0.00');
    }
    await dialog.locator('#count-CASH').fill('760.00');
    await dialog.locator('#count-CARD').fill('200.00');
    await dialog.getByRole('button', { name: t('stepper.next') }).click();
    await expect(dialog.locator('tfoot')).toContainText(money('0.00'));
    await dialog.getByRole('button', { name: t('stepper.next') }).click();
    await dialog.getByRole('button', { name: t('cash.close.submit') }).click();
    await expect(page.getByText(t('cash.session.closed.title'))).toBeVisible();
  });
});
