import { expect, Page } from '@playwright/test';

import { t } from './i18n';

/** The login screen of a node's web. */
export class LoginPage {
  constructor(private readonly page: Page) {}

  async open(webUrl: string): Promise<void> {
    await this.page.goto(`${webUrl}/login`);
    await expect(this.page.getByRole('heading', { name: t('session.login.title') })).toBeVisible();
  }

  async signIn(username: string, password: string): Promise<void> {
    await this.page.locator('#login-username').fill(username);
    await this.page.locator('#login-password').fill(password);
    await this.page.getByRole('button', { name: t('session.login.submit') }).click();
  }

  async expectError(key: string): Promise<void> {
    await expect(this.page.getByRole('alert')).toContainText(t(key));
  }
}

/** The change password screen, shown alone while the initial password is still pending. */
export class ChangePasswordPage {
  constructor(private readonly page: Page) {}

  async expectForced(): Promise<void> {
    await expect(this.page).toHaveURL(/\/change-password$/);
    await expect(this.page.getByRole('heading', { name: t('changePassword.title') })).toBeVisible();
    await expect(this.page.getByText(t('changePassword.mustChangeIntro'))).toBeVisible();
  }

  async change(current: string, next: string, confirm = next): Promise<void> {
    await this.page.locator('#current-password').fill(current);
    await this.page.locator('#new-password').fill(next);
    await this.page.locator('#confirm-password').fill(confirm);
    await this.page.getByRole('button', { name: t('changePassword.submit') }).click();
  }
}

/** Signs the administrator in on a node's web with the password chosen in E2E-01. */
export async function signInAsAdmin(page: Page, webUrl: string): Promise<void> {
  const { admin } = await import('./env');
  const login = new LoginPage(page);
  await login.open(webUrl);
  await login.signIn(admin.username, admin.password);
  await expect(page.locator('#user-menu-button')).toBeVisible();
}

/** Picks the first option of a select whose text contains the given text (option values are Angular's own). */
export async function selectOptionContaining(page: Page, selectId: string, text: string): Promise<void> {
  const value = await page.locator(`#${selectId} option`, { hasText: text }).first().getAttribute('value');
  await page.locator(`#${selectId}`).selectOption(value ?? '');
}

/**
 * An amount as the web shows it, in whatever format the browser's locale uses (460.00, 460,00 or 1,460.00): the test
 * writes the plain number and this matches it.
 */
export function money(amount: string): RegExp {
  const [whole, cents] = amount.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, '[.,\\s\\u00a0]?');
  return new RegExp(`(^|[^\\d])${grouped}[.,]${cents}($|[^\\d])`);
}
