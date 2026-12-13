import { expect, Page } from '@playwright/test';

import { t } from './i18n';
import { selectOptionContaining } from './pages';

/** Opens the cash session of a register on the "My cash" screen, step by step. */
export async function openCashSession(page: Page, webUrl: string, registerName: string, amount: string): Promise<void> {
  await page.goto(`${webUrl}/cash/session`);
  await selectOptionContaining(page, 'open-register', registerName);
  await page.getByRole('button', { name: t('stepper.next') }).click();
  await page.locator('#open-amount').fill(amount);
  await page.getByRole('button', { name: t('stepper.next') }).click();
  await page.getByRole('button', { name: t('cash.session.open.submit') }).click();
  await expect(page.getByRole('button', { name: t('cash.session.close.button') })).toBeVisible();
}

/**
 * Makes a cash order for the final consumer on the order screen (customer, type, products, summary) and goes on to the
 * payment screen. Each product is added and its quantity raised to the given number.
 */
export async function makeCashOrder(page: Page, webUrl: string, lines: OrderLine[]): Promise<void> {
  await fillCashOrder(page, webUrl, lines);
  await page.getByRole('button', { name: t('sales.order.save') }).click();
  await expect(page).toHaveURL(/\/sales\/checkout\/\d+/);
}

/** A product of an order: its quantity and, when the cashier changes it, its unit price. */
export interface OrderLine {
  readonly sku: string;
  readonly quantity: number;
  readonly unitPrice?: string;
}

/** The steps of makeCashOrder up to the summary, without saving. */
export async function fillCashOrder(page: Page, webUrl: string, lines: OrderLine[]): Promise<void> {
  await page.goto(`${webUrl}/sales/pos`);
  await page.getByRole('button', { name: t('sales.order.customer.finalConsumer'), exact: true }).click();
  await expect(page.getByTestId('selected-customer')).toContainText(t('customers.finalConsumer'));
  await page.getByRole('button', { name: t('stepper.next') }).click();
  await page.locator('#order-type-cash').check();
  await page.getByRole('button', { name: t('stepper.next') }).click();
  for (const line of lines) {
    // As a cashier types and presses Enter: the barcode first, then the text search, whose result is picked.
    await page.locator('#order-product-search').fill(line.sku);
    await page.locator('#order-product-search').press('Enter');
    await page.getByRole('button', { name: new RegExp(line.sku) }).first().click();
    for (let quantity = 1; quantity < line.quantity; quantity++) {
      await page.getByRole('row').filter({ hasText: line.sku })
        .getByRole('button', { name: t('sales.pos.lines.increase') }).click();
    }
    if (line.unitPrice !== undefined) {
      await page.getByRole('row').filter({ hasText: line.sku })
        .getByRole('button', { name: t('sales.order.products.changePrice') }).click();
      const dialog = page.getByRole('dialog');
      await dialog.locator('#order-unit-price').fill(line.unitPrice);
      await dialog.getByRole('button', { name: t('common.save') }).click();
      await expect(dialog).toHaveCount(0);
    }
  }
  await page.getByRole('button', { name: t('stepper.next') }).click();
}

/** Adds one payment on the payment screen. */
export async function addPayment(
  page: Page,
  payment: { method: string; amount: string; received?: string; reference?: string; card?: string },
): Promise<void> {
  await selectOptionContaining(page, 'checkout-pay-method', payment.method);
  await page.locator('#checkout-pay-amount').fill(payment.amount);
  if (payment.received) {
    await page.locator('#checkout-pay-received').fill(payment.received);
  }
  if (payment.reference) {
    await page.locator('#checkout-pay-reference').fill(payment.reference);
  }
  if (payment.card) {
    await page.locator('#checkout-pay-card').fill(payment.card);
  }
  await page.getByRole('button', { name: t('sales.checkout.payment.button') }).click();
}
