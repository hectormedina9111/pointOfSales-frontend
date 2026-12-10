import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { ConnectionView, SystemConnectionApi } from '../api/system-connection-api';

/**
 * Estado de conexión de este nodo con la central. Se consulta al arrancar; la pantalla de conexión
 * lo actualiza mientras la tienda espera la aprobación. Sin datos (el backend no responde), no
 * bloquea nada: la web se comporta como antes.
 */
@Injectable({ providedIn: 'root' })
export class StoreConnectionService {
  private readonly api = inject(SystemConnectionApi);

  private readonly viewSignal = signal<ConnectionView | null>(null);
  readonly view = this.viewSignal.asReadonly();

  /** Falso solo en una tienda que todavía no está aprobada por la central. */
  readonly allowsAccess = computed(() => {
    const view = this.viewSignal();
    return view === null || view.status === 'CENTRAL' || view.status === 'CONNECTED';
  });

  /** Consulta el estado al arrancar. Nunca falla: si el backend no responde, se queda sin datos. */
  load(): Promise<void> {
    return firstValueFrom(this.api.get()).then(
      (view) => this.set(view),
      () => undefined,
    );
  }

  set(view: ConnectionView): void {
    this.viewSignal.set(view);
  }
}
