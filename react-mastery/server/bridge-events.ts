import type {ServerResponse} from 'node:http';

// Notifications carry no job data or lease. Only an authenticated claim can take a job.
export class BridgeEvents {
  private readonly onEmpty?: () => void;
  constructor(onEmpty?: () => void) { this.onEmpty=onEmpty; }
  private listeners = new Set<ServerResponse>();
  get connected() { return this.listeners.size > 0; }

  subscribe(response: ServerResponse, hasWork: () => boolean) {
    const queued = hasWork();
    response.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    this.listeners.add(response);
    const keepAlive = setInterval(() => this.send(response, 'alive'), 15000);
    response.once('close', () => {
      clearInterval(keepAlive);
      this.listeners.delete(response);
      if (!this.connected) this.onEmpty?.();
    });
    this.send(response, 'ready');
    if (queued) this.send(response, 'work');
  }

  notify() {
    for (const response of this.listeners) this.send(response, 'work');
  }

  private send(response: ServerResponse, event: string) {
    if (!response.destroyed && !response.write(event + '\n')) response.destroy();
  }
}

export const aiEvents = new BridgeEvents();
export const macEvents = new BridgeEvents(() => aiEvents.notify());
export const speechEvents = new BridgeEvents();
