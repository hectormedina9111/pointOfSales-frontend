import { expect, test } from '@playwright/test';

import { NodeApi, unique } from '../support/api';
import { admin, nodes } from '../support/env';
import { t } from '../support/i18n';
import { LoginPage } from '../support/pages';

/** Administration screens a cashier must not reach, by their address. */
const ADMIN_SCREENS = ['/admin/users', '/admin/roles', '/organization/branches', '/catalog/products', '/stores/nodes'];

/**
 * E2E-06 (permissions on screen), stage 2 test plan in docs/plan.md: a cashier does not see the administration menus
 * and cannot open those screens by typing their address.
 */
test('E2E-06: a cashier sees no administration menus and cannot open them by address', async ({ page }) => {
  const cashier = unique('cajero');

  await test.step('the administrator creates a cashier, who sets their own password', async () => {
    const central = await NodeApi.open(nodes.central.api);
    await central.signIn(admin.username);
    await central.post('/api/v1/users', {
      username: cashier,
      fullName: 'Cajero de prueba',
      roleCodes: ['CASHIER'],
      initialPassword: admin.initialPassword,
    });
    const own = await NodeApi.open(nodes.central.api);
    await own.signIn(cashier, admin.initialPassword);
    await own.post('/api/v1/me/password', { currentPassword: admin.initialPassword, newPassword: admin.password });
    await own.dispose();
    await central.dispose();
  });

  await test.step('signed in, the cashier sees the sales menus and none of the administration ones', async () => {
    const login = new LoginPage(page);
    await login.open(nodes.central.web);
    await login.signIn(cashier, admin.password);
    await expect(page.locator('#user-menu-button')).toBeVisible();
    await expect(page.locator('a[href="/sales/pos"]').first()).toBeVisible();
    for (const screen of ADMIN_SCREENS) {
      await expect(page.locator(`a[href="${screen}"]`)).toHaveCount(0);
    }
  });

  for (const screen of ADMIN_SCREENS) {
    await test.step(`typing ${screen} does not open the screen`, async () => {
      await page.goto(`${nodes.central.web}${screen}`);
      await expect(page).not.toHaveURL(new RegExp(`${screen}$`));
    });
  }

  await test.step('the administration titles never show up', async () => {
    await page.goto(`${nodes.central.web}/admin/users`);
    await expect(page.getByRole('heading', { name: t('admin.users.title') })).toHaveCount(0);
  });
});
