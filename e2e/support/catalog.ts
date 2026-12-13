import { eventually, NodeApi, unique } from './api';
import { admin, nodes } from './env';

interface Page<T> {
  content: T[];
}

/** A product made by the administrator on the central node, as the product screen does (E2E-02 covers the screen). */
export interface TestProduct {
  id: number;
  sku: string;
  name: string;
}

export interface TestRegister {
  id: number;
  name: string;
  receiptPrefix: string;
}

/** Signs the administrator in on the central API, to prepare what a test needs before its screens. */
export async function centralAdmin(): Promise<NodeApi> {
  const central = await NodeApi.open(nodes.central.api);
  await central.signIn(admin.username);
  return central;
}

/** A product with ISV 15 % and the given price (ISV included). */
export async function createProduct(central: NodeApi, salePrice: string, extra: object = {}): Promise<TestProduct> {
  const sku = unique('E2E-');
  const name = `Producto ${sku}`;
  const countryId = (await central.get<Page<{ id: number }>>('/api/v1/countries')).content[0].id;
  const taxId = (await central.get<Page<{ id: number; code: string }>>('/api/v1/taxes?size=100')).content.find(
    (tax) => tax.code === 'ISV15',
  )!.id;
  const unitId = (await central.get<Page<{ id: number; code: string }>>('/api/v1/units-of-measure?size=100'))
    .content.find((unit) => unit.code === 'UNIT')!.id;
  const product = await central.post<{ id: number }>('/api/v1/products', {
    sku,
    name,
    taxId,
    unitOfMeasureId: unitId,
    salePrice,
    cost: '10.00',
    productType: 'GOOD',
    tracksInventory: true,
    serialMode: 'NONE',
    ...extra,
  });
  await central.put(`/api/v1/products/${product.id}/taxes`, [{ countryId, taxId }]);
  return { id: product.id, sku, name };
}

/** A cash register of a branch, with its own receipt prefix. */
export async function createRegister(central: NodeApi, branchId: number): Promise<TestRegister> {
  const code = unique('C').slice(-6);
  const receiptPrefix = `${code}-`;
  const register = await central.post<{ id: number }>('/api/v1/cash-registers', {
    branchId,
    code,
    name: `Caja ${code}`,
    receiptPrefix,
  });
  return { id: register.id, name: `Caja ${code}`, receiptPrefix };
}

/** Waits until a store has received the product and the register by replication. */
export async function awaitInStore(storeApiUrl: string, product: TestProduct, register?: TestRegister): Promise<void> {
  const store = await NodeApi.open(storeApiUrl);
  await eventually(() => store.signIn(admin.username), 90_000, 'the administrator on the store');
  await eventually(async () => {
    const products = await store.get<Page<{ id: number }>>(`/api/v1/products?q=${product.sku}`);
    if (!products.content.some((item) => item.id === product.id)) {
      return false;
    }
    if (!register) {
      return true;
    }
    const registers = await store.get<Page<{ id: number }>>('/api/v1/cash-registers?size=200');
    return registers.content.some((item) => item.id === register.id);
  }, 90_000, `product ${product.sku} on ${storeApiUrl}`);
  await store.dispose();
}
