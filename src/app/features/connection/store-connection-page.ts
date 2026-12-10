import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { ConnectionView, SystemConnectionApi } from '../../core/api/system-connection-api';
import { TranslationService } from '../../core/i18n/translation.service';
import { StoreConnectionService } from '../../core/system/store-connection.service';
import { ProblemAlertComponent } from '../../shared/components/problem-alert/problem-alert';
import { LocalDateTimePipe } from '../../shared/pipes/local-date-time.pipe';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { autoRefresh } from '../../shared/polling/auto-refresh';

/** Cada cuánto se consulta a la central mientras la tienda espera la aprobación. */
export const CONNECTION_REFRESH_MS = 10000;

/**
 * Pantalla de conexión de una tienda que aún no está aprobada (ruta connection, sin sesión).
 * Muestra el código de verificación mientras espera, o el motivo del rechazo, y permite enviar
 * una solicitud. Cuando la central la aprueba, pasa al inicio de sesión.
 */
@Component({
  selector: 'app-store-connection-page',
  imports: [ProblemAlertComponent, LocalDateTimePipe, TranslatePipe],
  templateUrl: './store-connection-page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StoreConnectionPageComponent {
  private readonly api = inject(SystemConnectionApi);
  private readonly connection = inject(StoreConnectionService);
  private readonly router = inject(Router);
  private readonly translation = inject(TranslationService);

  protected readonly view = this.connection.view;
  protected readonly submitting = signal(false);
  protected readonly refreshError = signal<unknown>(null);
  protected readonly requestError = signal<unknown>(null);

  /** Último error de la central, con su texto; si el código no tiene texto, uno genérico. */
  protected readonly lastErrorKey = computed(() => {
    const code = this.view()?.lastError;
    if (!code) {
      return null;
    }
    const key = `connection.lastError.${code}`;
    return this.translation.has(key) ? key : 'connection.lastError.generic';
  });

  constructor() {
    // La primera consulta la hace el refresco automático al activarse.
    autoRefresh(signal(true), () => this.refresh(), CONNECTION_REFRESH_MS);
  }

  protected sendRequest(): void {
    if (this.submitting()) {
      return;
    }
    this.submitting.set(true);
    this.requestError.set(null);
    this.api.request().subscribe({
      next: (view) => {
        this.submitting.set(false);
        this.apply(view);
      },
      error: (error: unknown) => {
        this.submitting.set(false);
        this.requestError.set(error);
      },
    });
  }

  private refresh(): void {
    this.api.get().subscribe({
      next: (view) => {
        this.refreshError.set(null);
        this.apply(view);
      },
      error: (error: unknown) => this.refreshError.set(error),
    });
  }

  /** Guarda el estado; con la tienda ya conectada, pasa al inicio de sesión. */
  private apply(view: ConnectionView): void {
    this.connection.set(view);
    if (view.status === 'CONNECTED' || view.status === 'CENTRAL') {
      void this.router.navigateByUrl('/login');
    }
  }
}
