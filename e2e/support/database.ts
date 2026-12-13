import { Client } from 'pg';

/**
 * The one change the E2E tests make in a database instead of on a screen (docs/plan.md, "Ajustes a pruebas"): moving a
 * sale's payment date back, because a test cannot wait for another day and no screen changes when a sale was paid.
 * The databases of the test stack listen on their node's address; the values are the stack's own test defaults.
 */
const databases = {
  store1: process.env.POS_E2E_STORE1_DB ?? 'postgresql://pos:pos@127.0.0.11:5432/pos',
  store2: process.env.POS_E2E_STORE2_DB ?? 'postgresql://pos:pos@127.0.0.12:5432/pos',
} as const;

export async function movePaymentDateBack(store: keyof typeof databases, saleId: number, days: number): Promise<void> {
  const client = new Client({ connectionString: databases[store] });
  await client.connect();
  try {
    const result = await client.query(
      `UPDATE sale SET paid_at = paid_at - make_interval(days => $2) WHERE id = $1`,
      [saleId, days],
    );
    if (result.rowCount !== 1) {
      throw new Error(`Sale ${saleId} not found in ${store}`);
    }
  } finally {
    await client.end();
  }
}
