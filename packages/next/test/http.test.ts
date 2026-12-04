import {
  createTrackeur,
  type Trackeur,
  type TrackeurEvent,
} from '@trackeur/core';
import { describe, expect, it } from 'vitest';
import {
  trackeurProxy,
  withTrackeur,
  type TrackeurNextOptions,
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

function incoming(
  path: string,
  headers?: Record<string, string>,
  method = 'GET',
): Request {
  return new Request(`http://localhost${path}`, {
    method,
    ...(headers !== undefined ? { headers } : {}),
  });
}

async function call(
  handler: (request: Request, context: undefined) => Promise<Response>,
  request: Request,
): Promise<Response> {
  return handler(request, undefined);
}

describe('withTrackeur', () => {
  it('capture la requête puis la réponse avec le statut et la durée', async () => {
    const { trackeur, events } = memoryTrackeur();
    const wrapped = withTrackeur(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return new Response('created', {
        status: 201,
        headers: { 'user-agent': 'ignored' },
      });
    }, trackeur);

    const request = incoming('/users', { 'user-agent': 'trackeur-test' });
    const response = await call(wrapped, request);
    await trackeur.flush();

    expect(response.status).toBe(201);
    expect(await response.text()).toBe('created');
    expect(events.map((event) => event.kind)).toEqual(['request', 'response']);
    expect(events[0]).toMatchObject({
      kind: 'request',
      data: {
        method: 'GET',
        path: '/users',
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
    expect(response.headers.get('x-request-id')).toBe(
      requests(events)[0]?.data?.requestId,
    );
  });

  it('retire la query string et la conserve si captureQuery est actif', async () => {
    const hidden = memoryTrackeur();
    const plain = withTrackeur(async () => new Response('ok'), hidden.trackeur);
    await call(plain, incoming('/search?q=trackeur'));
    await hidden.trackeur.flush();
    expect(hidden.events[0]?.data).toMatchObject({ path: '/search' });

    const shown = memoryTrackeur();
    const querying = withTrackeur(
      async () => new Response('ok'),
      shown.trackeur,
      {
        captureQuery: true,
      },
    );
    await call(querying, incoming('/search?q=trackeur'));
    await shown.trackeur.flush();
    expect(shown.events[0]?.data).toMatchObject({
      path: '/search?q=trackeur',
    });
  });

  it('ignore /_next, /favicon.ico et /health, y compris avec une query', async () => {
    const { trackeur, events } = memoryTrackeur();
    const wrapped = withTrackeur(
      async () => new Response(null, { status: 204 }),
      trackeur,
    );

    const health = await call(wrapped, incoming('/health?live=1'));
    const icon = await call(wrapped, incoming('/favicon.ico'));
    const asset = await call(wrapped, incoming('/_next/static/chunk.js'));
    const users = await call(wrapped, incoming('/users'));
    await trackeur.flush();

    expect(health.status).toBe(204);
    expect(icon.status).toBe(204);
    expect(asset.status).toBe(204);
    expect(health.headers.get('x-request-id')).toBeNull();
    expect(icon.headers.get('x-request-id')).toBeNull();
    expect(asset.headers.get('x-request-id')).toBeNull();
    expect(events).toHaveLength(2);
    expect(events[0]?.data).toMatchObject({ path: '/users' });
    expect(users.status).toBe(204);
    expect(users.headers.get('x-request-id')).toMatch(UUID);
  });

  it('remplace la liste par défaut par ignorePaths', async () => {
    const { trackeur, events } = memoryTrackeur();
    const options: TrackeurNextOptions = {
      ignorePaths: ['/metrics', /^\/private/],
    };
    const wrapped = withTrackeur(
      async () => new Response('ok'),
      trackeur,
      options,
    );

    await call(wrapped, incoming('/health'));
    await call(wrapped, incoming('/metrics'));
    await call(wrapped, incoming('/private/docs'));
    await call(wrapped, incoming('/public'));
    await trackeur.flush();

    expect(requests(events).map((event) => event.data?.path)).toEqual([
      '/health',
      '/public',
    ]);
  });

  it.each([
    ['x-forwarded-for', '203.0.113.8, 10.0.0.1', '203.0.113.8'],
    ['x-forwarded-for', '::ffff:203.0.113.4', '203.0.113.4'],
    ['x-real-ip', '203.0.113.5', '203.0.113.5'],
    ['x-real-ip', '::ffff:198.51.100.9', '198.51.100.9'],
  ] as const)('lit %s (%s)', async (name, value, expected) => {
    const { trackeur, events } = memoryTrackeur();
    const wrapped = withTrackeur(async () => new Response('ok'), trackeur);
    await call(wrapped, incoming('/users', { [name]: value }));
    await trackeur.flush();
    expect(events[0]?.data).toMatchObject({ ip: expected });
  });

  it('préfère le premier x-forwarded-for à x-real-ip', async () => {
    const { trackeur, events } = memoryTrackeur();
    const wrapped = withTrackeur(async () => new Response('ok'), trackeur);
    await call(
      wrapped,
      incoming('/users', {
        'x-forwarded-for': '198.51.100.14, 10.0.0.8',
        'x-real-ip': '203.0.113.5',
      }),
    );
    await trackeur.flush();
    expect(events[0]?.data).toMatchObject({ ip: '198.51.100.14' });
  });

  it('omet l’adresse quand aucun en-tête d’IP n’est présent', async () => {
    const { trackeur, events } = memoryTrackeur();
    const wrapped = withTrackeur(async () => new Response('ok'), trackeur);
    await call(wrapped, incoming('/users'));
    await trackeur.flush();
    expect(requests(events)[0]?.data?.ip).toBeUndefined();
  });

  it('propage le requestId entrant et en génère un sinon', async () => {
    const { trackeur, events } = memoryTrackeur();
    const wrapped = withTrackeur(async () => new Response('ok'), trackeur);

    const echoed = await call(
      wrapped,
      incoming('/users', { 'x-request-id': 'req-123' }),
    );
    const generated = await call(wrapped, incoming('/users'));
    await trackeur.flush();

    expect(echoed.headers.get('x-request-id')).toBe('req-123');
    expect(requests(events)[0]?.data?.requestId).toBe('req-123');
    expect(responses(events)[0]?.data?.requestId).toBe('req-123');

    const requestId = generated.headers.get('x-request-id');
    expect(requestId).toMatch(UUID);
    expect(requests(events)[1]?.data?.requestId).toBe(requestId);
    expect(responses(events)[1]?.data?.requestId).toBe(requestId);
  });

  it('remplace un requestId invalide', async () => {
    const { trackeur, events } = memoryTrackeur();
    const wrapped = withTrackeur(async () => new Response('ok'), trackeur);
    const response = await call(
      wrapped,
      incoming('/users', { 'x-request-id': 'bad id' }),
    );
    await trackeur.flush();

    const requestId = response.headers.get('x-request-id');
    expect(requestId).toMatch(UUID);
    expect(requests(events)[0]?.data?.requestId).toBe(requestId);
  });

  it('ajoute le userId retourné par getUserId', async () => {
    const { trackeur, events } = memoryTrackeur();
    const wrapped = withTrackeur(async () => new Response('ok'), trackeur, {
      getUserId(request) {
        return request.headers.get('x-user-id') ?? undefined;
      },
    });
    await call(wrapped, incoming('/users', { 'x-user-id': 'user-7' }));
    await trackeur.flush();
    expect(events[0]?.data).toMatchObject({ userId: 'user-7' });
  });

  it('capture l’erreur avec le requestId puis la relance', async () => {
    const { trackeur, events } = memoryTrackeur();
    const error = new Error('boom');
    const wrapped = withTrackeur(async () => {
      throw error;
    }, trackeur);

    await expect(
      call(wrapped, incoming('/boom', { 'x-request-id': 'req-9' })),
    ).rejects.toBe(error);
    await trackeur.flush();

    expect(events.map((event) => event.kind)).toEqual(['request', 'error']);
    expect(events[1]).toMatchObject({
      kind: 'error',
      data: { message: 'boom', requestId: 'req-9' },
    });
    expect(requests(events)[0]?.data?.requestId).toBe('req-9');
  });

  it('marque aborted quand le signal de la requête est annulé', async () => {
    const { trackeur, events } = memoryTrackeur();
    const controller = new AbortController();
    const wrapped = withTrackeur(async () => {
      controller.abort();
      return new Response('ok');
    }, trackeur);
    const request = new Request('http://localhost/slow', {
      signal: controller.signal,
    });

    const response = await call(wrapped, request);
    await trackeur.flush();

    expect(response.status).toBe(200);
    expect(responses(events)[0]?.data).toMatchObject({
      path: '/slow',
      aborted: true,
    });
  });

  it('transmet le contexte du route handler', async () => {
    const { trackeur } = memoryTrackeur();
    const context = { params: Promise.resolve({ id: 'ada' }) };
    let seen: unknown;
    const wrapped = withTrackeur(async (_request, received) => {
      seen = received;
      return new Response('ok');
    }, trackeur);

    await wrapped(incoming('/users/ada'), context);
    expect(seen).toBe(context);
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
    const wrapped = withTrackeur(async () => new Response('ok'), failing, {
      getUserId() {
        throw new Error('user id failed');
      },
    });

    const response = await call(wrapped, incoming('/users'));
    expect(response.status).toBe(200);
    expect(await response.text()).toBe('ok');
  });

  it('relance l’erreur d’origine même si la capture lève', async () => {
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
    const error = new Error('boom');
    const wrapped = withTrackeur(async () => {
      throw error;
    }, failing);

    await expect(call(wrapped, incoming('/boom'))).rejects.toBe(error);
  });

  it('n’attend pas le transport pour renvoyer la réponse', async () => {
    const blocked = createTrackeur({
      transport: {
        name: 'blocked',
        send() {
          return new Promise(() => undefined);
        },
      },
    });
    const wrapped = withTrackeur(
      async () => new Response(null, { status: 204 }),
      blocked,
    );

    const startedAt = Date.now();
    const response = await call(wrapped, incoming('/users'));
    expect(response.status).toBe(204);
    expect(Date.now() - startedAt).toBeLessThan(1000);
  });
});

describe('trackeurProxy', () => {
  it('capture seulement la requête et ajoute x-request-id', async () => {
    const { trackeur, events } = memoryTrackeur();
    const proxy = trackeurProxy(trackeur);
    const response = await proxy(
      incoming('/users', {
        'user-agent': 'trackeur-test',
        'x-forwarded-for': '203.0.113.8, 10.0.0.1',
      }),
    );
    await trackeur.flush();

    expect(events.map((event) => event.kind)).toEqual(['request']);
    expect(events[0]).toMatchObject({
      kind: 'request',
      data: {
        method: 'GET',
        path: '/users',
        ip: '203.0.113.8',
        userAgent: 'trackeur-test',
      },
    });
    const requestId = requests(events)[0]?.data?.requestId;
    expect(response.headers.get('x-request-id')).toBe(requestId);
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('x-middleware-override-headers')).toBe(
      'x-request-id',
    );
    expect(response.headers.get('x-middleware-request-x-request-id')).toBe(
      requestId,
    );
    expect(response.status).toBe(200);
  });

  it('propage le requestId entrant', async () => {
    const { trackeur, events } = memoryTrackeur();
    const proxy = trackeurProxy(trackeur);
    const response = await proxy(
      incoming('/users', { 'x-request-id': 'req-123' }),
    );
    await trackeur.flush();

    expect(response.headers.get('x-request-id')).toBe('req-123');
    expect(response.headers.get('x-middleware-request-x-request-id')).toBe(
      'req-123',
    );
    expect(events[0]?.data).toMatchObject({ requestId: 'req-123' });
  });

  it('ignore les chemins par défaut sans poser d’identifiant', async () => {
    const { trackeur, events } = memoryTrackeur();
    const proxy = trackeurProxy(trackeur);
    const health = await proxy(incoming('/health'));
    const asset = await proxy(incoming('/_next/static/chunk.js'));
    await trackeur.flush();

    expect(events).toHaveLength(0);
    expect(health.headers.get('x-middleware-next')).toBe('1');
    expect(health.headers.get('x-request-id')).toBeNull();
    expect(asset.headers.get('x-request-id')).toBeNull();
  });

  it('n’attend pas le transport', async () => {
    const blocked = createTrackeur({
      transport: {
        name: 'blocked',
        send() {
          return new Promise(() => undefined);
        },
      },
    });
    const proxy = trackeurProxy(blocked);
    const startedAt = Date.now();
    const response = await proxy(incoming('/users'));
    expect(response.headers.get('x-request-id')).toMatch(UUID);
    expect(Date.now() - startedAt).toBeLessThan(1000);
  });
});
