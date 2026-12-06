import type {Bootstrap} from '../shared/types.ts';

export type Connection = Bootstrap['connection'];
export const codexConnectURL = 'clarity-codex://connect';
export class ConnectionWaitExpired extends Error {}

export async function waitForCodex(
  read: (signal: AbortSignal) => Promise<Connection>,
  signal: AbortSignal,
  {timeoutMs = 8000, intervalMs = 2000} = {},
): Promise<Connection> {
  const deadline = Date.now() + timeoutMs;
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]);
  let lastError: unknown;
  while (!bounded.aborted && Date.now() < deadline) {
    try {
      const connection = await read(bounded);
      if (connection.available) return connection;
      lastError = undefined;
    } catch (error) {
      if (bounded.aborted) break;
      lastError = error;
    }
    await new Promise<void>(resolve => {
      const finish = () => { clearTimeout(timer); bounded.removeEventListener('abort', finish); resolve(); };
      const timer = setTimeout(finish, Math.min(intervalMs, Math.max(0, deadline - Date.now())));
      bounded.addEventListener('abort', finish, {once:true});
      if (bounded.aborted) finish();
    });
  }
  if (signal.aborted) throw signal.reason;
  if (lastError instanceof Error) throw lastError;
  throw new ConnectionWaitExpired('Codex connection timed out.');
}
