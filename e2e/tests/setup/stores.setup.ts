import { test } from '@playwright/test';

import { eventually, NodeApi } from '../../support/api';
import { admin, nodes } from '../../support/env';
import { saveStack } from '../../support/stack';

interface Page<T> {
  content: T[];
}

interface ConnectionRequest {
  id: number;
  nodeNumber: number;
}

/**
 * Before the tests that need the stores (docs/plan.md, "Ambiente E2E"): the administrator approves both stores' connection
 * requests through the central API, each for its own branch, and assigns themself to both branches. Then it waits until
 * both stores are connected and have replicated the administrator, so the tests can sign in there.
 */
test('both stores are approved and replicating', async () => {
  test.setTimeout(240_000);
  const central = await NodeApi.open(nodes.central.api);
  await central.signIn(admin.username);
  const countryId = (await central.get<Page<{ id: number }>>('/api/v1/countries')).content[0].id;
  const adminId = (await central.get<{ id: number }>('/api/v1/me')).id;

  const branches: Record<'store1' | 'store2', number> = { store1: 0, store2: 0 };
  for (const [store, nodeNumber] of [['store1', 1], ['store2', 2]] as const) {
    let pending: ConnectionRequest | undefined;
    await eventually(async () => {
      const list = await central.get<Page<ConnectionRequest>>(
        `/api/v1/store-connection-requests?status=PENDING&nodeNumber=${nodeNumber}`,
      );
      pending = list.content[0];
      return pending !== undefined;
    }, 120_000, `the connection request of store ${nodeNumber}`);
    const branch = await central.post<{ id: number }>('/api/v1/branches', {
      code: `TDA${nodeNumber}`,
      name: `Tienda ${nodeNumber}`,
      countryId,
      allowNegativeStock: true,
      active: true,
    });
    await central.post(`/api/v1/store-connection-requests/${pending!.id}/approve`, { branchId: branch.id });
    branches[store] = branch.id;
  }
  await central.put(`/api/v1/users/${adminId}/branches`, { branchIds: [branches.store1, branches.store2] });

  for (const store of [nodes.store1, nodes.store2]) {
    const storeApi = await NodeApi.open(store.api);
    await eventually(
      async () => (await storeApi.get<{ status: string }>('/api/v1/system/connection')).status === 'CONNECTED',
      120_000,
      `store ${store.api} connected`,
    );
    await eventually(() => storeApi.signIn(admin.username), 120_000, `the administrator replicated to ${store.api}`);
    await storeApi.dispose();
  }
  await central.dispose();

  saveStack({ branches });
});
