import { request } from 'node:http';

/**
 * Cuts and restores a store's internet the same way as the backend's scripts/simulate-outage.sh: the store's API
 * container leaves the compose network "wan" (its only way to the central node) and stays on its own LAN, so it keeps
 * working with its own data. The tests run in a container without the docker CLI, so this talks to the Docker Engine
 * API through the socket that scripts/run-e2e.sh mounts.
 */
const socketPath = process.env.POS_E2E_DOCKER_SOCKET ?? '/var/run/docker.sock';
const project = process.env.COMPOSE_PROJECT_NAME ?? 'pos-e2e';

type Store = 'store1' | 'store2';

export async function setOutage(store: Store, down: boolean): Promise<void> {
  const container = await single<{ Id: string }>('/containers/json', [
    `com.docker.compose.project=${project}`,
    `com.docker.compose.service=${store}-api`,
  ]);
  const network = await single<{ Id: string }>('/networks', [
    `com.docker.compose.project=${project}`,
    'com.docker.compose.network=wan',
  ]);
  const details = await docker<{ Containers: Record<string, unknown> }>('GET', `/networks/${network.Id}`);
  const connected = container.Id in (details.Containers ?? {});
  if (down && connected) {
    await docker('POST', `/networks/${network.Id}/disconnect`, { Container: container.Id, Force: true });
  } else if (!down && !connected) {
    await docker('POST', `/networks/${network.Id}/connect`, { Container: container.Id });
  }
}

async function single<T>(path: string, labels: string[]): Promise<T> {
  const filters = encodeURIComponent(JSON.stringify({ label: labels }));
  const found = await docker<T[]>('GET', `${path}?filters=${filters}`);
  if (found.length !== 1) {
    throw new Error(`Expected one result for ${path} with ${labels.join(', ')}, found ${found.length}`);
  }
  return found[0];
}

function docker<T>(method: string, path: string, body?: unknown): Promise<T> {
  const payload = body === undefined ? undefined : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = request(
      { socketPath, path, method, headers: payload ? { 'Content-Type': 'application/json' } : {} },
      (res) => {
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => {
          if ((res.statusCode ?? 500) >= 300) {
            reject(new Error(`Docker ${method} ${path} answered ${res.statusCode}: ${text}`));
          } else {
            resolve((text ? JSON.parse(text) : undefined) as T);
          }
        });
      },
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}
