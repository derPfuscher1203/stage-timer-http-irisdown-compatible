import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { PersistedTimerState } from './types.js';

export function readPersistedState(path = 'state.json'): PersistedTimerState | null {
  const absolutePath = resolve(path);
  if (!existsSync(absolutePath)) return null;

  try {
    return JSON.parse(readFileSync(absolutePath, 'utf8')) as PersistedTimerState;
  } catch {
    return null;
  }
}

export function writePersistedState(state: PersistedTimerState, path = 'state.json'): void {
  writeFileSync(resolve(path), `${JSON.stringify(state, null, 2)}\n`, 'utf8');
}
