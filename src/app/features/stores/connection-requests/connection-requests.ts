import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, ParamMap, Params, Router, RouterLink } from '@angular/router';
import { debounceTime } from 'rxjs';

import { BranchView, BranchesApi } from '../../../core/api/branches-api';
import { listAllPages } from '../../../core/api/page';
import {
  StoreConnectionRequestFilters,
  StoreConnectionRequestStatus,
  StoreConnectionRequestView,
  StoreConnectionRequestsApi,
} from '../../../core/api/store-connection-requests-api';
import { FieldLabelComponent } from '../../../shared/components/field-label/field-label';
import { PaginationComponent } from '../../../shared/components/pagination/pagination';
import { ProblemAlertComponent } from '../../../shared/components/problem-alert/problem-alert';
import { IfPrivilegeDirective } from '../../../shared/directives/if-privilege.directive';
import { PagedList } from '../../../shared/paging/paged-list';
import { LocalDateTimePipe } from '../../../shared/pipes/local-date-time.pipe';
import { TranslatePipe } from '../../../shared/pipes/translate.pipe';
import { autoRefresh } from '../../../shared/polling/auto-refresh';

/** Pausa tras teclear o cambiar un filtro antes de consultar, en milisegundos. */
const FILTER_DEBOUNCE_MS = 300;
/** Con las pendientes a la vista, la lista se refresca sola: alguien puede estar decidiendo a la vez. */
const PENDING_REFRESH_MS = 15000;

const STATUSES: readonly StoreConnectionRequestStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'COLLECTED'];
const DEFAULT_STATUS: StoreConnectionRequestStatus = 'PENDING';
/** Las solicitudes más recientes primero. */
const SORT = 'createdAt,desc';
const NODE_NUMBER_PATTERN = /^[1-9]\d*$/;

const STATUS_CLASSES: Readonly<Record<StoreConnectionRequestStatus, string>> = {
  PENDING: 'text-bg-primary',
  APPROVED: 'text-bg-success',
  REJECTED: 'text-bg-danger',
  COLLECTED: 'text-bg-secondary',
};

/** Filtros de la consulta, ya validados. nodeNumber "" significa cualquier número. */
interface RequestQuery {
  readonly status: StoreConnectionRequestStatus;
  readonly nodeNumber: string;
}

/** Acción abierta en una fila: el formulario en línea de aprobar o de rechazar. */
interface OpenAction {
  readonly id: number;
  readonly mode: 'approve' | 'reject';
}

/** Aviso de éxito: clave de traducción y sus parámetros. */
interface Notice {
  readonly key: string;
  readonly params?: Readonly<Record<string, string | number>>;
}

/** Valida los filtros de la URL o del formulario. Lo que no es válido se descarta. */
function normalize(status: string | null | undefined, nodeNumber: string | null | undefined): RequestQuery {
  const text = String(nodeNumber ?? '').trim();
  return {
    status: STATUSES.find((option) => option === status) ?? DEFAULT_STATUS,
    nodeNumber: NODE_NUMBER_PATTERN.test(text) ? text : '',
  };
}

/**
 * Solicitudes de conexión de las tiendas (ruta stores/connection-requests). El estado y el número de
 * tienda viven en la URL; el servidor filtra y pagina. Aprobar y rechazar se hacen en línea en la
 * fila, sin diálogo.
 */
@Component({
  selector: 'app-connection-requests',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ProblemAlertComponent,
    PaginationComponent,
    LocalDateTimePipe,
    TranslatePipe,
    IfPrivilegeDirective,
    FieldLabelComponent,
  ],
  templateUrl: './connection-requests.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectionRequestsComponent {
  private readonly api = inject(StoreConnectionRequestsApi);
  private readonly branchesApi = inject(BranchesApi);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly statuses = STATUSES;
  protected readonly columnCount = 9;

  /** Controles de los filtros. La consulta vigente sale de la URL, no de aquí. */
  protected readonly filterForm = this.fb.group({
    status: this.fb.control<StoreConnectionRequestStatus>(DEFAULT_STATUS),
    nodeNumber: '',
  });

  /** Consulta vigente, la que pidió la URL. */
  protected readonly query = signal<RequestQuery>(normalize(null, null));
  protected readonly pendingOnly = computed(() => this.query().status === 'PENDING');

  protected readonly requests = new PagedList<StoreConnectionRequestView>(
    (request) => this.api.list(request, this.filters()),
    SORT,
  );

  /** Sucursales activas para el selector de aprobación. */
  protected readonly branches = signal<readonly BranchView[]>([]);
  protected readonly branchesError = signal<unknown>(null);

  protected readonly openAction = signal<OpenAction | null>(null);
  /** Fila cuya acción se está enviando; mientras haya una, no se envía otra. */
  protected readonly busyId = signal<number | null>(null);
  protected readonly actionError = signal<unknown>(null);
  protected readonly notice = signal<Notice | null>(null);

  /** Formulario de aprobar: "" es sin sucursal. Solo hay una fila abierta a la vez. */
  protected readonly approveForm = this.fb.group({
    branchId: '',
  });

  protected readonly rejectForm = this.fb.group({
    reason: this.fb.control('', [Validators.required, Validators.pattern(/\S/)]),
  });

  constructor() {
    this.filterForm.valueChanges
      .pipe(debounceTime(FILTER_DEBOUNCE_MS), takeUntilDestroyed())
      .subscribe(() => this.applyForm());

    this.route.queryParamMap.pipe(takeUntilDestroyed()).subscribe((params) => this.onParams(params));

    // Las pendientes se refrescan solas; con otro estado, la lista se queda como está hasta que se cambie.
    autoRefresh(this.pendingOnly, () => this.requests.load(), PENDING_REFRESH_MS);

    listAllPages((request) => this.branchesApi.list(request), 'code').subscribe({
      next: (list) => this.branches.set(list.filter((branch) => branch.active)),
      error: (error: unknown) => this.branchesError.set(error),
    });
  }

  protected isOpen(request: StoreConnectionRequestView, mode: OpenAction['mode']): boolean {
    const open = this.openAction();
    return open !== null && open.id === request.id && open.mode === mode;
  }

  /** Abre o cierra el formulario de aprobar de una fila. */
  protected toggleApprove(request: StoreConnectionRequestView): void {
    this.toggle(request, 'approve');
    this.approveForm.reset({ branchId: '' });
  }

  /** Abre o cierra el formulario de rechazar de una fila. */
  protected toggleReject(request: StoreConnectionRequestView): void {
    this.toggle(request, 'reject');
    this.rejectForm.reset({ reason: '' });
  }

  protected closeAction(): void {
    this.openAction.set(null);
    this.actionError.set(null);
  }

  protected approve(request: StoreConnectionRequestView): void {
    if (this.busyId() !== null) {
      return;
    }
    const raw = this.approveForm.getRawValue().branchId;
    this.busyId.set(request.id);
    this.actionError.set(null);
    this.api.approve(request.id, raw === '' ? null : Number(raw)).subscribe({
      next: () => {
        this.busyId.set(null);
        this.openAction.set(null);
        this.notice.set({ key: 'connection.requests.approved', params: { number: request.nodeNumber } });
        this.requests.load();
      },
      error: (error: unknown) => this.onActionError(error),
    });
  }

  protected reject(request: StoreConnectionRequestView): void {
    if (this.busyId() !== null) {
      return;
    }
    if (this.rejectForm.invalid) {
      this.rejectForm.markAllAsTouched();
      return;
    }
    const reason = this.rejectForm.getRawValue().reason.trim();
    this.busyId.set(request.id);
    this.actionError.set(null);
    this.api.reject(request.id, reason).subscribe({
      next: () => {
        this.busyId.set(null);
        this.openAction.set(null);
        this.notice.set({ key: 'connection.requests.rejected', params: { number: request.nodeNumber } });
        this.requests.load();
      },
      error: (error: unknown) => this.onActionError(error),
    });
  }

  protected isInvalid(control: AbstractControl): boolean {
    return control.invalid && control.touched;
  }

  protected statusClass(status: StoreConnectionRequestStatus): string {
    return `badge ${STATUS_CLASSES[status]}`;
  }

  private toggle(request: StoreConnectionRequestView, mode: OpenAction['mode']): void {
    this.actionError.set(null);
    this.notice.set(null);
    this.openAction.set(this.isOpen(request, mode) ? null : { id: request.id, mode });
  }

  /** Un error de acción: se muestra, y la lista se recarga por si la solicitud ya no está pendiente. */
  private onActionError(error: unknown): void {
    this.busyId.set(null);
    this.actionError.set(error);
    this.requests.load();
  }

  private filters(): StoreConnectionRequestFilters {
    const q = this.query();
    return {
      status: q.status,
      nodeNumber: q.nodeNumber === '' ? null : Number(q.nodeNumber),
    };
  }

  /** Los filtros del formulario cambiaron: se escriben en la URL. */
  private applyForm(): void {
    this.navigateTo(this.formQuery());
  }

  private formQuery(): RequestQuery {
    const raw = this.filterForm.getRawValue();
    return normalize(raw.status, raw.nodeNumber);
  }

  private navigateTo(query: RequestQuery): void {
    const queryParams: Params = {
      status: query.status,
      nodeNumber: query.nodeNumber === '' ? null : query.nodeNumber,
    };
    void this.router.navigate([], { relativeTo: this.route, queryParams });
  }

  /** La URL cambió (filtro, atrás o adelante): se actualiza el formulario y se consulta la primera página. */
  private onParams(params: ParamMap): void {
    const next = normalize(params.get('status'), params.get('nodeNumber'));
    this.query.set(next);
    this.openAction.set(null);
    if (JSON.stringify(next) !== JSON.stringify(this.formQuery())) {
      this.filterForm.patchValue({ status: next.status, nodeNumber: next.nodeNumber }, { emitEvent: false });
    }
    this.requests.restart();
  }
}
