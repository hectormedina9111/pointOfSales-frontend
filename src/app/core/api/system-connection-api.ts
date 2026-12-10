import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

/**
 * Estado de la conexión de este nodo con la central (ConnectionStatus del backend).
 * CENTRAL es la central; CONNECTED es una tienda ya aprobada.
 */
export type ConnectionStatus = 'CENTRAL' | 'CONNECTED' | 'PENDING' | 'REJECTED' | 'NOT_SENT';

/**
 * Respuesta de /api/v1/system/connection (record ConnectionView). Es pública en todos los nodos.
 * lastError es el código del último error al hablar con la central, si lo hubo.
 */
export interface ConnectionView {
  readonly status: ConnectionStatus;
  readonly verificationCode: string | null;
  readonly nodeNumber: number | null;
  readonly sentAt: string | null;
  readonly lastCheckedAt: string | null;
  readonly lastError: string | null;
  readonly rejectReason: string | null;
}

/**
 * Llamadas a /api/v1/system/connection. No piden sesión: la tienda las usa antes de poder entrar.
 * Escrito a mano hasta que `npm run api:update` genere src/app/api.
 */
@Injectable({ providedIn: 'root' })
export class SystemConnectionApi {
  private readonly http = inject(HttpClient);

  get(): Observable<ConnectionView> {
    return this.http.get<ConnectionView>('/api/v1/system/connection');
  }

  /** Envía (o reenvía) la solicitud de conexión con un código de verificación nuevo. */
  request(): Observable<ConnectionView> {
    return this.http.post<ConnectionView>('/api/v1/system/connection/request', null);
  }
}
