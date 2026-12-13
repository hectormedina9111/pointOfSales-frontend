import { expect, test } from '@playwright/test';

import { eventually, NodeApi } from '../support/api';
import { awaitInStore, centralAdmin, createProduct, createRegister } from '../support/catalog';
import { movePaymentDateBack } from '../support/database';
import { admin, nodes } from '../support/env';
import { t } from '../support/i18n';
import { money, selectOptionContaining, signInAsAdmin } from '../support/pages';
import { addPayment, makeCashOrder, openCashSession } from '../support/sale';
import { stack } from '../support/stack';

/**
 * E2E-05 (return and credit note), stage 2 test plan in docs/plan.md: a sale of another day is returned on store 1, the
 * return issues a credit note, and the credit note pays a sale on store 2.
 */
test('E2E-05: a return of another day issues a credit note that pays a sale in the other store', async ({ browser }) => {
  test.setTimeout(300_000);
  const central = await centralAdmin();
  const product = await createProduct(central, '115.00');
  const register1 = await createRegister(central, stack().branches.store1);
  const register2 = await createRegister(central, stack().branches.store2);
  await awaitInStore(nodes.store1.api, product, register1);
  await awaitInStore(nodes.store2.api, product, register2);

  const store1 = await browser.newPage();
  await signInAsAdmin(store1, nodes.store1.web);
  let saleId = 0;

  await test.step('on store 1, a sale of 115.00 in cash', async () => {
    await openCashSession(store1, nodes.store1.web, register1.name, '0.00');
    await makeCashOrder(store1, nodes.store1.web, [{ sku: product.sku, quantity: 1 }]);
    await addPayment(store1, { method: 'Efectivo', amount: '115.00', received: '115.00' });
    await store1.getByRole('button', { name: t('sales.checkout.confirm') }).click();
    await expect(store1).toHaveURL(/\/sales\/tickets\/\d+/);
    saleId = Number(store1.url().split('/').pop());
  });

  await test.step('the sale is from two days ago (the payment date is moved back in the store database)', async () => {
    await movePaymentDateBack('store1', saleId, 2);
  });

  let creditNote = '';
  await test.step('returning it, step by step, issues a credit note instead of money', async () => {
    await store1.goto(`${nodes.store1.web}/sales/orders/${saleId}/return`);
    await store1.getByRole('button', { name: t('sales.return.lines.returnAll') }).click();
    await expect(store1.getByTestId('return-total')).toContainText(money('115.00'));
    await store1.getByRole('button', { name: t('stepper.next') }).click();
    await store1.locator('#return-reason').fill('El cliente cambió de opinión');
    // The text carries the amount; the part before it is enough to know the screen chose a credit note.
    await expect(store1.getByText(t('sales.return.creditNote.info').split('{')[0].trim())).toBeVisible();
    await store1.getByRole('button', { name: t('stepper.next') }).click();
    await expect(store1.getByTestId('summary-total')).toContainText(money('115.00'));
    await store1.getByRole('button', { name: t('sales.return.confirm') }).click();
    await expect(store1).toHaveURL(/\/sales\/tickets\/\d+/);
    await expect(store1.locator('main')).toContainText(t('sales.ticket.creditNote'));

    // The number is on the ticket; it is read through the API only to type it on the other store.
    const storeApi = await NodeApi.open(nodes.store1.api);
    await storeApi.signIn(admin.username);
    const returnId = Number(store1.url().split('/').pop());
    creditNote = (await storeApi.get<{ creditNote: { number: string } }>(`/api/v1/sales/${returnId}`)).creditNote.number;
    await storeApi.dispose();
    await expect(store1.locator('main')).toContainText(creditNote);
  });

  await test.step('the credit note reaches the central node, where its balance lives', async () => {
    await eventually(async () => {
      const notes = await central.get<{ content: { number: string }[] }>(`/api/v1/credit-notes?search=${creditNote}`);
      return notes.content.some((note) => note.number === creditNote);
    }, 90_000, `credit note ${creditNote} on the central node`);
  });

  await test.step('on store 2, the credit note pays a sale of 115.00', async () => {
    const store2 = await browser.newPage();
    await signInAsAdmin(store2, nodes.store2.web);
    await openCashSession(store2, nodes.store2.web, register2.name, '0.00');
    await makeCashOrder(store2, nodes.store2.web, [{ sku: product.sku, quantity: 1 }]);
    await selectOptionContaining(store2, 'checkout-pay-method', 'Nota de crédito');
    await store2.locator('#checkout-pay-credit-note').fill(creditNote);
    await store2.getByRole('button', { name: t('sales.checkout.creditNote.check') }).click();
    await expect(store2.getByTestId('credit-note-balance')).toContainText(money('115.00'));
    await store2.getByRole('button', { name: t('sales.checkout.payment.button') }).click();
    await expect(store2.getByTestId('pending-amount')).toContainText(money('0.00'));
    await store2.getByRole('button', { name: t('sales.checkout.confirm') }).click();
    await expect(store2).toHaveURL(/\/sales\/tickets\/\d+/);
    await expect(store2.locator('main')).toContainText(creditNote);
  });

  await test.step('the credit note has no balance left', async () => {
    await eventually(async () => {
      const notes = await central.get<{ content: { number: string; balance: number }[] }>(
        `/api/v1/credit-notes?search=${creditNote}`,
      );
      return Number(notes.content.find((note) => note.number === creditNote)?.balance) === 0;
    }, 90_000, `credit note ${creditNote} spent`);
  });
  await central.dispose();
});
