import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** What the store setup leaves for the tests: each store's branch. */
export interface Stack {
  branches: { store1: number; store2: number };
}

const file = join(__dirname, '..', 'test-results', '.stack.json');

export function saveStack(stack: Stack): void {
  mkdirSync(join(file, '..'), { recursive: true });
  writeFileSync(file, JSON.stringify(stack, null, 2));
}

export function stack(): Stack {
  return JSON.parse(readFileSync(file, 'utf8')) as Stack;
}
