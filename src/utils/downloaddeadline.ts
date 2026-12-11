import { AsyncLocalStorage } from 'node:async_hooks';
import type { RestRequest } from 'detritus-client-rest/lib/request';
import type { Request } from 'detritus-rest';

// The high-level Discord methods (including attachment.upload) create their own REST requests.
// Bind the signal when the request is created, before it can enter a shared rate-limit bucket.
interface DownloadScope {
  signal: AbortSignal,
  check: () => void,
  retry: boolean,
}
const storageKey = Symbol.for('notsobot.downloadDeadline');
const storage: AsyncLocalStorage<DownloadScope> = (globalThis as any)[storageKey] ??= new AsyncLocalStorage<DownloadScope>();

export class DownloadTimeoutError extends Error {}

export async function withDownloadDeadline<T>(
  deadline: number,
  work: (signal: AbortSignal) => Promise<T>,
  {retry = true} = {},
): Promise<T> {
  const controller = new AbortController();
  const error = new DownloadTimeoutError('Download timed out');
  let active = true;
  const expired = Promise.withResolvers<never>();
  const expire = () => {
    controller.abort(error);
    expired.reject(error);
  };
  const check = () => {
    if (active && Date.now() >= deadline) expire();
    controller.signal.throwIfAborted();
  };
  const timer = setTimeout(expire, Math.max(0, deadline - Date.now()));
  try {
    const running = storage.run({signal: controller.signal, check, retry}, async () => {
      check();
      return work(controller.signal);
    });
    return await Promise.race([expired.promise, running]);
  } finally {
    clearTimeout(timer);
    // A busy event loop can settle the work before the timeout callback runs.
    if (Date.now() >= deadline) expire();
    active = false;
    controller.signal.throwIfAborted();
  }
}

export function checkDownloadDeadline(): void {
  storage.getStore()?.check();
}

export function bindDownloadDelivery(request: Request, restRequest: RestRequest): void {
  const scope = storage.getStore();
  if (!scope || request.method === 'GET') return;
  const path = request.route?.path;
  // Replies, follow-ups and Discord's two-step attachment upload. Shared settings fetches and
  // DELETE /jobs (which still has to go out after cancellation) have their own lifetimes.
  if (!(path ? /^\/(?:interactions|webhooks|channels)\//.test(path) : request.method === 'PUT')) return;
  request.options.signal = request.options.signal ? AbortSignal.any([request.options.signal, scope.signal]) : scope.signal;
  scope.check();
  if (!scope.retry) {
    restRequest.maxRetries = 0;
    restRequest.maxRatelimitRetries = 0;
    restRequest.maxSharedRatelimitRetries = 0;
  }
  const send = request.send.bind(request);
  request.send = async () => {
    scope.check();
    return send();
  };
}
