import {
  createServer,
  request as httpRequest,
  type IncomingHttpHeaders,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import type { TrackeurEvent, TrackeurUser } from '@trackeur/core';
import { describe, expect, it } from 'vitest';
import {
  createNodeTrackeur,
  identify,
  trackeurErrorHandler,
  trackeurMiddleware,
} from '../src/index.js';

function requests(events: readonly TrackeurEvent[]) {
  return events.filter((event) => event.kind === 'request');
}

function headerId(req: IncomingMessage): string | null {
  const raw = req.headers['x-user-id'];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function userFromHeader(req: IncomingMessage): TrackeurUser | null {
  const id = headerId(req);
  return id === null ? null : { id, email: `${id}@example.com` };
}

describe('scope par requête', () => {
  it('ne mélange pas les utilisateurs de deux requêtes simultanées', async () => {
    const events: TrackeurEvent[] = [];
    const trackeur = createNodeTrackeur({
      transport: {
        name: 'memory',
        send(event) {
          events.push(event);
        },
      },
    });
    let entered = 0;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const middleware = trackeurMiddleware(trackeur, {
      getUser(req) {
        entered += 1;
        const id = headerId(req) ?? 'anonymous';
        return gate.then(() => ({ id, email: `${id}@example.com` }));
      },
    });
    const server = createServer((req, res) => {
      middleware(req, res, () => {
        void handle(req, res);
      });
    });

    await listen(server);
    const port = portOf(server);
    try {
      const pending = Promise.all([
        send(port, '/alice', { 'x-user-id': 'alice' }),
        send(port, '/bob', { 'x-user-id': 'bob' }),
      ]);
      await waitFor(() => entered === 2);
      release();
      await pending;
      await trackeur.flush();
    } finally {
      await close(server);
    }

    const auth = events.filter((event) => event.kind === 'auth');
    expect(auth).toHaveLength(2);
    expect(auth.map((event) => event.user?.id).sort()).toEqual([
      'alice',
      'bob',
    ]);
    for (const event of auth) {
      expect(event.user?.id).toBe(
        event.kind === 'auth' ? event.data?.action : undefined,
      );
    }

    for (const path of ['/alice', '/bob']) {
      const request = requests(events).find(
        (event) => event.kind === 'request' && event.data?.path === path,
      );
      const response = events.find(
        (event) => event.kind === 'response' && event.data?.path === path,
      );
      const id = path.slice(1);
      expect(request?.user).toEqual({ id, email: `${id}@example.com` });
      expect(response?.user).toEqual({ id, email: `${id}@example.com` });
    }

    async function handle(
      req: IncomingMessage,
      res: ServerResponse,
    ): Promise<void> {
      await new Promise((resolve) => setTimeout(resolve, 20));
      const id = headerId(req) ?? '';
      trackeur.capture({ kind: 'auth', data: { action: id } });
      res.statusCode = 200;
      res.end(id);
    }
  });

  it('laisse la requête aboutir quand getUser lève, et prévient onError', async () => {
    const events: TrackeurEvent[] = [];
    const warnings: unknown[] = [];
    const trackeur = createNodeTrackeur({
      onError(error) {
        warnings.push(error);
      },
      transport: {
        name: 'memory',
        send(event) {
          events.push(event);
        },
      },
    });
    const middleware = trackeurMiddleware(trackeur, {
      getUser() {
        throw new Error('annuaire indisponible');
      },
    });
    const server = createServer((req, res) => {
      middleware(req, res, () => {
        res.statusCode = 200;
        res.end('ok');
      });
    });

    await listen(server);
    try {
      const response = await send(portOf(server), '/users');
      await trackeur.flush();
      expect(response.statusCode).toBe(200);
      expect(response.body).toBe('ok');
    } finally {
      await close(server);
    }

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toBeInstanceOf(Error);
    expect(requests(events)[0]?.user).toBeUndefined();
    expect(events.some((event) => event.kind === 'response')).toBe(true);
  });

  it('identify remplace l’utilisateur pour la réponse et l’erreur', async () => {
    const events: TrackeurEvent[] = [];
    const trackeur = createNodeTrackeur({
      transport: {
        name: 'memory',
        send(event) {
          events.push(event);
        },
      },
    });
    const middleware = trackeurMiddleware(trackeur, {
      getUser: userFromHeader,
    });
    const server = createServer((req, res) => {
      middleware(req, res, () => {
        identify(req, {
          id: 'grace',
          email: 'grace@example.com',
          role: 'admin',
        });
        trackeurErrorHandler(trackeur)(new Error('boom'), req, res, () => {
          res.statusCode = 500;
          res.end('boom');
        });
      });
    });

    await listen(server);
    try {
      const response = await send(portOf(server), '/login', {
        'x-user-id': 'ada',
      });
      await trackeur.flush();
      expect(response.statusCode).toBe(500);
    } finally {
      await close(server);
    }

    const request = requests(events)[0];
    const error = events.find((event) => event.kind === 'error');
    expect(request?.user).toEqual({ id: 'ada', email: 'ada@example.com' });
    expect(error?.user).toEqual({
      id: 'grace',
      email: 'grace@example.com',
      role: 'admin',
    });
  });
});

function listen(server: ReturnType<typeof createServer>): Promise<void> {
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
}

function close(server: ReturnType<typeof createServer>): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}

function portOf(server: ReturnType<typeof createServer>): number {
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new Error('expected a tcp port');
  }
  return address.port;
}

function send(
  port: number,
  path: string,
  headers?: IncomingHttpHeaders,
): Promise<{ statusCode: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { hostname: '127.0.0.1', port, path, method: 'GET', headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
        });
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

async function waitFor(ready: () => boolean): Promise<void> {
  const started = Date.now();
  while (!ready()) {
    if (Date.now() - started > 2000) {
      throw new Error('les deux requêtes ne sont pas entrées dans getUser');
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}
