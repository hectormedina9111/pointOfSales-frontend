import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';

import { MenuItem } from '../api/me-api';
import { AuthService } from './auth.service';

/**
 * Una pantalla solo se abre si el usuario tiene el menú que lleva a ella (data.menu, la ruta de ese menú). Sin él,
 * escribir la dirección lleva al inicio: los menús salen de los privilegios MENU del usuario, así que no se fijan roles
 * en el código. Las rutas sin data.menu (inicio, sesión, conexión) no se revisan.
 */
export const menuGuard: CanActivateFn = (route) => {
  const menu = route.data['menu'] as string | undefined;
  if (menu === undefined) {
    return true;
  }
  return hasMenuRoute(inject(AuthService).menus(), menu) ? true : inject(Router).createUrlTree(['/']);
};

function hasMenuRoute(items: readonly MenuItem[], route: string): boolean {
  return items.some((item) => item.route === route || hasMenuRoute(item.children, route));
}
