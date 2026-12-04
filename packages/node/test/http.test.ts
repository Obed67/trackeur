import {
  createServer,
  request as httpRequest,
  type IncomingHttpHeaders,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  createTrackeur,
  type Trackeur,
  type TrackeurEvent,
} from '@trackeur/core';
import { describe, expect, it } from 'vitest';
import {
  trackeurMiddleware,
  wrapHandler,
  type TrackeurHttpHandler,
  type TrackeurMiddlewareOptions,
} from '../src/index.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requests(events: readonly TrackeurEvent[]) {
  return events.filter(
    (event): event is Extract<TrackeurEvent, { kind: 'request' }> =>
      event.kind === 'request',
  );
}

function responses(events: readonly TrackeurEvent[]) {
  return events.filter(
    (event): event is Extract<TrackeurEvent, { kind: 'response' }> =>
      event.kind === 'response',
  );
}

interface ClientResponse {
  readonly statusCode: number;
  readonly headers: IncomingHttpHeaders;
  readonly body: string;
}

function memoryTrackeur(): { trackeur: Trackeur; events: TrackeurEvent[] } {
  const events: TrackeurEvent[] = [];
  const trackeur = createTrackeur({
    transport: {
      name: 'memory',
      send(event) {
        events.push(event);
      },
    },
  });
  return { trackeur, events };
}

async function withServer(
  handle: TrackeurHttpHandler,
  options: TrackeurMiddlewareOptions | undefined,
  run: (
    port: number,
    events: TrackeurEvent[],
    trackeur: Trackeur,
  ) => Promise<void>,
  trackeur: Trackeur = memoryTrackeur().trackeur,
  events: TrackeurEvent[] = [],
): Promise<void> {
  const middleware = trackeurMiddleware(trackeur, options);
  const server = createServer((req, res) => {
    middleware(req, res, () => {
      handle(req, res);
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const address = server.address();
  if (address === null || typeof address === 'string') {
    server.close();
    throw new Error('expected a tcp port');
  }

  try {
    await run(address.port, events, trackeur);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });
  }
}

function send(
  port: number,
  path: string,
  headers?: IncomingHttpHeaders,
  method = 'GET',
): Promise<ClientResponse> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { hostname: '127.0.0.1', port, path, method, headers },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
        });
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', reject);
    req.end();
  });
}

function header(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function end(res: ServerResponse, statusCode: number, body = ''): void {
  res.statusCode = statusCode;
  res.end(body);
}

describe('trackeurMiddleware', () => {
  it('capture la requête puis la réponse avec le statut et la durée', async () => {
    const { trackeur, events } = memoryTrackeur();

    await withServer(
      (_req, res) => {
        setTimeout(() => {
          end(res, 201, 'created');
        }, 40);
      },
      undefined,
      async (port) => {
        const response = await send(port, '/users', {
          'user-agent': 'trackeur-test',
        });
        await trackeur.flush();

        expect(response.statusCode).toBe(201);
        expect(events.map((event) => event.kind)).toEqual([
          'request',
          'response',
        ]);
        expect(events[0]).toMatchObject({
          kind: 'request',
          data: {
            method: 'GET',
            path: '/users',
            ip: '127.0.0.1',
            userAgent: 'trackeur-test',
          },
        });
        expect(events[1]).toMatchObject({
          kind: 'response',
          data: {
            method: 'GET',
            path: '/users',
            statusCode: 201,
            aborted: false,
          },
        });
        const durationMs = responses(events)[0]?.data?.durationMs;
        expect(durationMs).toBeGreaterThanOrEqual(30);
        expect(requests(events)[0]?.data?.requestId).toBe(
          responses(events)[0]?.data?.requestId,
        );
      },
      trackeur,
      events,
    );
  });

  it('retire la query string et la conserve si captureQuery est actif', async () => {
    const { trackeur, events } = memoryTrackeur();

    await withServer(
      (_req, res) => {
        end(res, 200, 'ok');
      },
      undefined,
      async (port) => {
        await send(port, '/search?q=trackeur');
        await trackeur.flush();
        expect(events[0]?.data).toMatchObject({ path: '/search' });
      },
      trackeur,
      events,
    );

    const captured = memoryTrackeur();
    await withServer(
      (_req, res) => {
        end(res, 200, 'ok');
      },
      { captureQuery: true },
      async (port) => {
        await send(port, '/search?q=trackeur');
        await captured.trackeur.flush();
        expect(captured.events[0]?.data).toMatchObject({
          path: '/search?q=trackeur',
        });
      },
      captured.trackeur,
      captured.events,
    );
  });

  it('ignore /health et /favicon.ico, y compris avec une query', async () => {
    const { trackeur, events } = memoryTrackeur();

    await withServer(
      (_req, res) => {
        end(res, 204);
      },
      undefined,
      async (port) => {
        const health = await send(port, '/health?live=1');
        const icon = await send(port, '/favicon.ico');
        const users = await send(port, '/users');
        await trackeur.flush();

        expect(health.statusCode).toBe(204);
        expect(icon.statusCode).toBe(204);
        expect(health.headers['x-request-id']).toBeUndefined();
        expect(events).toHaveLength(2);
        expect(events[0]?.data).toMatchObject({ path: '/users' });
        expect(users.statusCode).toBe(204);
      },
      trackeur,
      events,
    );
  });

  it('remplace la liste par défaut par ignorePaths', async () => {
    const { trackeur, events } = memoryTrackeur();

    await withServer(
      (_req, res) => {
        end(res, 200, 'ok');
      },
      { ignorePaths: ['/metrics', /^\/private/] },
      async (port) => {
        await send(port, '/health');
        await send(port, '/metrics');
        await send(port, '/private/docs');
        await send(port, '/public');
        await trackeur.flush();

        expect(events.filter((event) => event.kind === 'request')).toEqual([
          expect.objectContaining({
            data: expect.objectContaining({ path: '/health' }),
          }),
          expect.objectContaining({
            data: expect.objectContaining({ path: '/public' }),
          }),
        ]);
      },
      trackeur,
      events,
    );
  });

  it('utilise l’adresse du socket quand trustProxy est inactif', async () => {
    const { trackeur, events } = memoryTrackeur();

    await withServer(
      (_req, res) => {
        end(res, 200, 'ok');
      },
      undefined,
      async (port) => {
        await send(port, '/users', {
          'x-forwarded-for': '203.0.113.8, 10.0.0.1',
          'cf-connecting-ip': '203.0.113.4',
          'x-real-ip': '203.0.113.5',
        });
        await trackeur.flush();
        expect(events[0]?.data).toMatchObject({ ip: '127.0.0.1' });
      },
      trackeur,
      events,
    );
  });

  it.each([
    ['x-forwarded-for', '203.0.113.8, 10.0.0.1', '203.0.113.8'],
    ['cf-connecting-ip', '::ffff:203.0.113.4', '203.0.113.4'],
    ['x-real-ip', '203.0.113.5', '203.0.113.5'],
  ] as const)(
    'lit %s quand trustProxy est actif',
    async (name, value, expected) => {
      const { trackeur, events } = memoryTrackeur();

      await withServer(
        (_req, res) => {
          end(res, 200, 'ok');
        },
        { trustProxy: true },
        async (port) => {
          await send(port, '/users', { [name]: value });
          await trackeur.flush();
          expect(events[0]?.data).toMatchObject({ ip: expected });
        },
        trackeur,
        events,
      );
    },
  );

  it('préfère le premier x-forwarded-for aux autres en-têtes', async () => {
    const { trackeur, events } = memoryTrackeur();

    await withServer(
      (_req, res) => {
        end(res, 200, 'ok');
      },
      { trustProxy: true },
      async (port) => {
        await send(port, '/users', {
          'x-forwarded-for': '198.51.100.14, 10.0.0.8',
          'cf-connecting-ip': '203.0.113.4',
          'x-real-ip': '203.0.113.5',
        });
        await trackeur.flush();
        expect(events[0]?.data).toMatchObject({ ip: '198.51.100.14' });
      },
      trackeur,
      events,
    );
  });

  it('propage le requestId entrant et en génère un sinon', async () => {
    const { trackeur, events } = memoryTrackeur();

    await withServer(
      (_req, res) => {
        end(res, 200, 'ok');
      },
      undefined,
      async (port) => {
        const echoed = await send(port, '/users', {
          'x-request-id': 'req-123',
        });
        const generated = await send(port, '/users');
        await trackeur.flush();

        expect(header(echoed.headers['x-request-id'])).toBe('req-123');
        expect(requests(events)[0]?.data?.requestId).toBe('req-123');
        expect(responses(events)[0]?.data?.requestId).toBe('req-123');

        const requestId = header(generated.headers['x-request-id']);
        expect(requestId).toMatch(UUID);
        expect(requests(events)[1]?.data?.requestId).toBe(requestId);
        expect(responses(events)[1]?.data?.requestId).toBe(requestId);
      },
      trackeur,
      events,
    );
  });

  it('ajoute le userId retourné par getUserId', async () => {
    const { trackeur, events } = memoryTrackeur();

    await withServer(
      (_req, res) => {
        end(res, 200, 'ok');
      },
      {
        getUserId(req) {
          const id = req.headers['x-user-id'];
          return typeof id === 'string' ? id : undefined;
        },
      },
      async (port) => {
        await send(port, '/users', { 'x-user-id': 'user-7' });
        await trackeur.flush();
        expect(events[0]?.data).toMatchObject({ userId: 'user-7' });
      },
      trackeur,
      events,
    );
  });

  it('marque aborted quand le client coupe avant la fin', async () => {
    const { trackeur, events } = memoryTrackeur();
    let arrived = (): void => {};
    const started = new Promise<void>((resolve) => {
      arrived = resolve;
    });

    await withServer(
      (_req, res) => {
        res.statusCode = 200;
        arrived();
      },
      undefined,
      async (port) => {
        const client = httpRequest({
          hostname: '127.0.0.1',
          port,
          path: '/slow',
          method: 'GET',
        });
        client.on('error', () => {
          // Coupure volontaire du client.
        });
        client.end();
        await started;
        client.destroy();

        const deadline = Date.now() + 1000;
        while (!events.some((event) => event.kind === 'response')) {
          if (Date.now() > deadline) {
            throw new Error('response event was not captured');
          }
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        await trackeur.flush();

        expect(events.map((event) => event.kind)).toEqual([
          'request',
          'response',
        ]);
        expect(events[1]).toMatchObject({
          kind: 'response',
          data: {
            path: '/slow',
            aborted: true,
            requestId: requests(events)[0]?.data?.requestId,
          },
        });
      },
      trackeur,
      events,
    );
  });

  it('répond quand la capture ou getUserId lève une erreur', async () => {
    const broken = createTrackeur();
    const failing: Trackeur = {
      config: broken.config,
      capture() {
        throw new Error('capture failed');
      },
      captureError() {
        throw new Error('capture failed');
      },
      setUser() {
        return undefined;
      },
      withScope(fn) {
        return fn();
      },
      runWithScope(fn) {
        return fn();
      },
      flush: () => broken.flush(),
      shutdown: () => broken.shutdown(),
    };

    await withServer(
      (_req, res) => {
        end(res, 200, 'ok');
      },
      {
        getUserId() {
          throw new Error('user id failed');
        },
      },
      async (port) => {
        const startedAt = Date.now();
        const response = await send(port, '/users');
        expect(response.statusCode).toBe(200);
        expect(response.body).toBe('ok');
        expect(Date.now() - startedAt).toBeLessThan(1000);
      },
      failing,
      [],
    );
  });

  it('n’attend pas le transport pour envoyer la réponse', async () => {
    const blocked = createTrackeur({
      transport: {
        name: 'blocked',
        send() {
          return new Promise(() => undefined);
        },
      },
    });

    await withServer(
      (_req, res) => {
        end(res, 204);
      },
      undefined,
      async (port) => {
        const startedAt = Date.now();
        const response = await send(port, '/users');
        expect(response.statusCode).toBe(204);
        expect(Date.now() - startedAt).toBeLessThan(1000);
      },
      blocked,
      [],
    );
  });
});

describe('wrapHandler', () => {
  it('capture la requête d’un handler http natif', async () => {
    const { trackeur, events } = memoryTrackeur();
    const server = createServer(
      wrapHandler(trackeur, (_req, res) => {
        end(res, 200, 'wrapped');
      }),
    );

    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const address = server.address() as AddressInfo;

    try {
      const response = await send(address.port, '/native');
      await trackeur.flush();
      expect(response.body).toBe('wrapped');
      expect(events.map((event) => event.kind)).toEqual([
        'request',
        'response',
      ]);
      expect(events[0]?.data).toMatchObject({ path: '/native' });
      expect(events[1]?.data).toMatchObject({
        statusCode: 200,
        aborted: false,
        requestId: requests(events)[0]?.data?.requestId,
      });
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
          } else {
            resolve();
          }
        });
      });
    }
  });
});
