import { existsSync } from 'node:fs';
import type { IncomingMessage, Server } from 'node:http';
import path from 'node:path';
import type { TrackeurEvent, Transport } from '@trackeur/core';
import { consoleTransport, detectionPlugin, redact } from '@trackeur/core';
import { geoipPlugin } from '@trackeur/geoip';
import {
  createNodeTrackeur,
  identify,
  trackeurErrorHandler,
  trackeurMiddleware,
} from '@trackeur/node';
import { sqliteTransport, type SqliteTransport } from '@trackeur/sqlite';
import express, {
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import { dataDir, databasePath } from './database-path.js';

const EXPECTED_PASSWORD = 'secret';
const cityDbPath = path.join(dataDir, 'GeoLite2-City.mmdb');
const asnDbPath = path.join(dataDir, 'GeoLite2-ASN.mmdb');
const storage = sqliteTransport({ path: databasePath });
const pretty = consoleTransport({ format: 'pretty' });

const trackeur = createNodeTrackeur({
  serviceName: 'example-express',
  transport: fanOut(storage, pretty),
  plugins: [
    detectionPlugin(),
    ...(existsSync(cityDbPath)
      ? [
          geoipPlugin({
            cityDbPath,
            ...(existsSync(asnDbPath) ? { asnDbPath } : {}),
          }),
        ]
      : []),
  ],
});

const app = express();
app.use(
  trackeurMiddleware(trackeur, {
    trustProxy: false,
    getUser(req) {
      const id = headerValue(req, 'x-user-id');
      return id === undefined ? null : { id, email: `${id}@example.com` };
    },
  }),
);
app.use(express.json());

app.get('/', (_req, res) => {
  res.status(200).json({ ok: true });
});

app.get('/api/users', (_req, res) => {
  res.status(200).json({
    users: [
      { id: 'usr_ada', name: 'Ada Lovelace' },
      { id: 'usr_grace', name: 'Grace Hopper' },
    ],
  });
});

app.post('/login', (req, res) => {
  const { email, password } = credentials(req.body);
  if (password !== EXPECTED_PASSWORD) {
    res.status(401).json(
      redact({
        email,
        password,
        error: 'invalid credentials',
      }),
    );
    return;
  }
  identify(req, {
    id: email.length > 0 ? email : 'user',
    email,
    role: 'member',
  });
  res.status(200).json({ ok: true });
});

app.get('/boom', () => {
  throw new Error('boom');
});

app.get('/health', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use(trackeurErrorHandler(trackeur));
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  void next;
  const error = err instanceof Error ? err : new Error('internal error');
  res.status(500).json({ error: error.message });
});

const port = listenPort();
const server = app.listen(port, () => {
  console.log(`http://localhost:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    shutdown(server).then(
      () => {
        process.exit(0);
      },
      () => {
        process.exit(1);
      },
    );
  });
}

function headerValue(req: IncomingMessage, name: string): string | undefined {
  const raw = req.headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function credentials(body: unknown): { email: string; password: string } {
  if (typeof body !== 'object' || body === null) {
    return { email: '', password: '' };
  }
  const record = body as Record<string, unknown>;
  return {
    email: typeof record.email === 'string' ? record.email : '',
    password: typeof record.password === 'string' ? record.password : '',
  };
}

function listenPort(): number {
  const raw = process.env.PORT;
  if (raw === undefined || raw.trim() === '') {
    return 3000;
  }
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`PORT invalide : ${raw}`);
  }
  return port;
}

let stopping = false;

async function shutdown(httpServer: Server): Promise<void> {
  if (stopping) {
    return;
  }
  stopping = true;
  if (httpServer.listening) {
    await closeServer(httpServer);
  }
  await storage.shutdown();
  await trackeur.shutdown();
}

function fanOut(local: SqliteTransport, consoleOut: Transport): Transport {
  return {
    name: 'sqlite+console',
    send(event: TrackeurEvent) {
      const stored = local.send(event);
      consoleOut.send(event);
      return stored;
    },
  };
}

function closeServer(httpServer: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    httpServer.close((error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}
