/**
 * Where each node runs and the test values shared by every E2E test. scripts/run-e2e.sh (in this repository) exports the variables; the
 * defaults match it, so a test can also run against a stack started by hand.
 */
export const nodes = {
  central: {
    web: process.env.POS_E2E_CENTRAL_WEB ?? 'http://127.0.0.10',
    api: process.env.POS_E2E_CENTRAL_API ?? 'http://127.0.0.10:8080',
  },
  store1: {
    web: process.env.POS_E2E_STORE1_WEB ?? 'http://127.0.0.11',
    api: process.env.POS_E2E_STORE1_API ?? 'http://127.0.0.11:8080',
  },
  store2: {
    web: process.env.POS_E2E_STORE2_WEB ?? 'http://127.0.0.12',
    api: process.env.POS_E2E_STORE2_API ?? 'http://127.0.0.12:8080',
  },
  /** A store only for E2E-10 (e2e/compose.store3.yml): installed, but not connected until that test approves it. */
  store3: {
    web: process.env.POS_E2E_STORE3_WEB ?? 'http://127.0.0.13',
    api: process.env.POS_E2E_STORE3_API ?? 'http://127.0.0.13:8080',
  },
} as const;

/** Test values only. The initial password reaches the central node through POS_ADMIN_INITIAL_PASSWORD. */
export const admin = {
  username: 'admin',
  initialPassword: process.env.POS_ADMIN_INITIAL_PASSWORD ?? 'E2e-Initial-123',
  password: process.env.POS_E2E_ADMIN_PASSWORD ?? 'E2e-Admin-Pass-456',
} as const;
