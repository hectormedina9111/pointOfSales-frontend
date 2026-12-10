import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { StoreConnectionRequestsApi } from '../../core/api/store-connection-requests-api';
import { ProblemAlertComponent } from '../../shared/components/problem-alert/problem-alert';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { autoRefresh } from '../../shared/polling/auto-refresh';

/** Cada cuánto se cuentan las solicitudes pendientes en el inicio de la central. */
const REFRESH_MS = 15000;

/**
 * Widget "Solicitudes de tiendas pendientes" del inicio de la central: el número de solicitudes que
 * esperan decisión y el enlace a la pantalla. Solo aparece con el privilegio GET_STORE_CONNECTION_REQUESTS.
 */
@Component({
  selector: 'app-pending-store-requests-widget',
  imports: [RouterLink, TranslatePipe, ProblemAlertComponent],
  templateUrl: './pending-store-requests-widget.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PendingStoreRequestsWidgetComponent {
  private readonly api = inject(StoreConnectionRequestsApi);

  protected readonly count = signal<number | null>(null);
  protected readonly error = signal<unknown>(null);

  constructor() {
    // La primera carga la hace el refresco automático al activarse.
    autoRefresh(signal(true), () => this.load(), REFRESH_MS);
  }

  private load(): void {
    this.api.pendingCount().subscribe({
      next: (count) => {
        this.count.set(count);
        this.error.set(null);
      },
      error: (error: unknown) => this.error.set(error),
    });
  }
}
