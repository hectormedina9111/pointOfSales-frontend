import { eventually, NodeApi, unique } from './api';
import { admin } from './env';

/**
 * Creates a user with one role on the central node who may sign in at one branch, waits for them on that branch's store
 * and sets their own password there. Every test user shares the stack's test password.
 */
export async function createStoreUser(
  central: NodeApi,
  role: string,
  branchId: number,
  storeApiUrl: string,
): Promise<{ id: number; username: string; fullName: string }> {
  const username = unique(role.toLowerCase());
  const fullName = `Usuario ${username}`;
  const user = await central.post<{ id: number }>('/api/v1/users', {
    username,
    fullName,
    roleCodes: [role],
    initialPassword: admin.initialPassword,
  });
  await central.put(`/api/v1/users/${user.id}/branches`, { branchIds: [branchId] });

  // The user reaches the store by replication, still with the initial password, and changes it there as each user
  // may on a store (the change goes up to the central node).
  const store = await NodeApi.open(storeApiUrl);
  try {
    await eventually(() => store.signIn(username, admin.initialPassword), 90_000, `user ${username} on the store`);
    await store.post('/api/v1/me/password', { currentPassword: admin.initialPassword, newPassword: admin.password });
  } finally {
    await store.dispose();
  }
  return { id: user.id, username, fullName };
}
