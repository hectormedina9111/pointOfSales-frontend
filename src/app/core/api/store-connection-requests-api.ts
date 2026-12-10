import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';

import { Page, PageRequest, pageParams } from './page';

/** Estados de una solicitud de conexión de tienda (StoreConnectionRequestStatus del backend). */
export type StoreConnectionRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'COLLECTED';

/**
 * Solicitud de conexión de una tienda, vista desde la central (record StoreConnectionRequestView).
 * El código de verificación es el que muestra la tienda: el administrador lo compara antes de aprobar.
 */
export interface StoreConnectionRequestView {
  readonly id: number;
  readonly nodeNumber: number;
  readonly hostname: string | null;
  readonly ipAddress: string | null;
  readonly appVersion: string | null;
  readonly verificationCode: string;
  readonly status: StoreConnectionRequestStatus;
  /** Verdadero si ya hay una tienda activa con ese número: aprobarla reemplaza su instalación. */
  readonly replacesActiveNode: boolean;
  readonly storeNodeId: number | null;
  readonly decidedByName: string | null;
  readonly decidedAt: string | null;
  readonly rejectReason: string | null;
  readonly createdAt: string;
}

/** Filtros del listado de solicitudes. nodeNumber null significa cualquier número. */
export interface StoreConnectionRequestFilters {
  readonly status: StoreConnectionRequestStatus;
  readonly nodeNumber: number | null;
}

/**
 * Llamadas a /api/v1/store-connection-requests. Solo existen en la central: en una tienda responden 403.
 * Escrito a mano hasta que `npm run api:update` genere src/app/api.
 */
@Injectable({ providedIn: 'root' })
export class StoreConnectionRequestsApi {
  private readonly http = inject(HttpClient);

  list(request: PageRequest, filters: StoreConnectionRequestFilters): Observable<Page<StoreConnectionRequestView>> {
    let params: HttpParams = pageParams(request).set('status', filters.status);
    if (filters.nodeNumber !== null) {
      params = params.set('nodeNumber', filters.nodeNumber);
    }
    return this.http.get<Page<StoreConnectionRequestView>>('/api/v1/store-connection-requests', { params });
  }

  /** Cuántas solicitudes esperan decisión. Una sola petición: se lee totalElements. */
  pendingCount(): Observable<number> {
    return this.list({ page: 0, size: 1 }, { status: 'PENDING', nodeNumber: null }).pipe(
      map((page) => page.totalElements),
    );
  }

  /** branchId null aprueba la tienda sin sucursal. */
  approve(id: number, branchId: number | null): Observable<StoreConnectionRequestView> {
    return this.http.post<StoreConnectionRequestView>(`/api/v1/store-connection-requests/${id}/approve`, { branchId });
  }

  reject(id: number, reason: string): Observable<StoreConnectionRequestView> {
    return this.http.post<StoreConnectionRequestView>(`/api/v1/store-connection-requests/${id}/reject`, { reason });
  }
}
