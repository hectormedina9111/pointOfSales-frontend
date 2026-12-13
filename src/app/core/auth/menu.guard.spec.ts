import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';

import { MenuItem } from '../api/me-api';
import { AuthService } from './auth.service';
import { menuGuard } from './menu.guard';

function menu(route: string | null, children: MenuItem[] = []): MenuItem {
  return { code: route ?? 'GROUP', name: route ?? 'Group', route, icon: null, children };
}

function routeWith(data: Record<string, unknown> = {}): ActivatedRouteSnapshot {
  return { data } as unknown as ActivatedRouteSnapshot;
}

describe('menuGuard', () => {
  const menus = signal<readonly MenuItem[]>([]);

  beforeEach(() => {
    menus.set([menu(null, [menu('/sales/pos'), menu('/sales')]), menu('/customers')]);
    TestBed.configureTestingModule({
      providers: [provideZonelessChangeDetection(), provideRouter([]), { provide: AuthService, useValue: { menus } }],
    });
  });

  function run(data: Record<string, unknown>): boolean | UrlTree {
    return TestBed.runInInjectionContext(() => menuGuard(routeWith(data), {} as RouterStateSnapshot)) as
      | boolean
      | UrlTree;
  }

  it('lets in a screen whose menu the user has, also inside a group', () => {
    expect(run({ menu: '/customers' })).toBe(true);
    expect(run({ menu: '/sales/pos' })).toBe(true);
  });

  it('sends to the home page a screen whose menu the user does not have', () => {
    const result = run({ menu: '/admin/users' });

    expect(result).toBeInstanceOf(UrlTree);
    expect(TestBed.inject(Router).serializeUrl(result as UrlTree)).toBe('/');
  });

  it('does not take a longer address for a menu the user has', () => {
    expect(run({ menu: '/sales/payment-methods' })).toBeInstanceOf(UrlTree);
  });

  it('does not check routes without a menu, such as the home page', () => {
    expect(run({})).toBe(true);
  });

  it('refuses every screen with a menu while the menus are empty', () => {
    menus.set([]);

    expect(run({ menu: '/customers' })).toBeInstanceOf(UrlTree);
  });
});
