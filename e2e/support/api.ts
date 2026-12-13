import { APIRequestContext, expect, request } from '@playwright/test';

import { admin } from './env';

/**
 * A node's API, used by the tests only to prepare what a person would have prepared before (approving stores, for
 * example) and to wait for the system. Everything a test checks happens in the browser.
 */
export class NodeApi {
  private constructor(
    private readonly context: APIRequestContext,
    private token: string | undefined,
  ) {}

  static async open(baseUrl: string): Promise<NodeApi> {
    return new NodeApi(await request.newContext({ baseURL: baseUrl }), undefined);
  }

  /** Signs in; returns false (and keeps no token) when the node refuses the user. */
  async signIn(username: string, password: string = admin.password): Promise<boolean> {
    const response = await this.context.post('/api/v1/auth/login', { data: { username, password } });
    if (!response.ok()) {
      return false;
    }
    this.token = (await response.json()).accessToken;
    return true;
  }

  async get<T>(path: string): Promise<T> {
    const response = await this.context.get(path, { headers: this.headers() });
    expect(response.ok(), `GET ${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
    return (await response.json()) as T;
  }

  /** True when GET answers with a success status (a missing resource answers 404). */
  async exists(path: string): Promise<boolean> {
    return (await this.context.get(path, { headers: this.headers() })).ok();
  }

  async post<T>(path: string, data: unknown): Promise<T> {
    const response = await this.context.post(path, { data, headers: this.headers() });
    expect(response.ok(), `POST ${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  async put<T>(path: string, data: unknown): Promise<T> {
    const response = await this.context.put(path, { data, headers: this.headers() });
    expect(response.ok(), `PUT ${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  async dispose(): Promise<void> {
    await this.context.dispose();
  }

  private headers(): Record<string, string> {
    return this.token ? { Authorization: `Bearer ${this.token}` } : {};
  }
}

/** Repeats a check until it passes or the time runs out, as a person who waits and reloads would. */
export async function eventually(check: () => Promise<boolean>, timeoutMs: number, what: string): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) {
      throw new Error(`Timed out after ${timeoutMs / 1000} s waiting for: ${what}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
}

/** A short unique suffix for names and codes, so tests never clash with each other or with earlier runs. */
export function unique(prefix: string): string {
  return `${prefix}${Date.now().toString(36).slice(-5).toUpperCase()}`;
}
