import { DurableObject } from 'cloudflare:workers';
import { handle, initSchema, RateLimiter, route } from './core.ts';

type Env = { COUNTER: DurableObjectNamespace<Counter> };

export class Counter extends DurableObject {
  private limiter = new RateLimiter();

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    initSchema(ctx.storage.sql);
  }

  async fetch(request: Request): Promise<Response> {
    // The Worker passes the address in a header. It is hashed in memory and never stored.
    const ip = request.headers.get('x-client-ip') ?? '';
    return handle(request, this.ctx.storage.sql, this.limiter, ip, Date.now());
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (!route(request)) return new Response('Not found', { status: 404 });
    const forward = new Request(request);
    forward.headers.set('x-client-ip', request.headers.get('cf-connecting-ip') ?? '');
    return env.COUNTER.getByName('global').fetch(forward);
  },
};
