import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';

import { StoreConnectionService } from './store-connection.service';

/**
 * Una tienda que la central aún no ha aprobado no entra a ninguna pantalla: va a la de conexión.
 * Sin datos de conexión (el backend no respondió al arrancar), deja pasar, como antes.
 */
export const connectionGuard: CanActivateChildFn = () => {
  const connection = inject(StoreConnectionService);
  return connection.allowsAccess() ? true : inject(Router).createUrlTree(['/connection']);
};
