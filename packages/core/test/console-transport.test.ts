import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  consoleTransport,
  type ConsoleOutput,
} from '../src/console-transport.js';
import type { TrackeurEvent } from '../src/types/event.js';

const ID = '11111111-1111-1111-1111-111111111111';
const TIMESTAMP = '2026-06-15T12:02:11.123Z';
const ESC = String.fromCharCode(27);

interface Captured {
  log: string[];
  warn: string[];
  error: string[];
}

function clock(timestamp: string): string {
  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

const TIME = clock(TIMESTAMP);

function capture(): { output: ConsoleOutput; lines: Captured } {
  const lines: Captured = { log: [], warn: [], error: [] };
  return {
    lines,
    output: {
      log(message) {
        lines.log.push(message);
      },
      warn(message) {
        lines.warn.push(message);
      },
      error(message) {
        lines.error.push(message);
      },
    },
  };
}

function request(): TrackeurEvent {
  return {
    id: ID,
    timestamp: TIMESTAMP,
    kind: 'request',
    data: { method: 'GET', path: '/api/users' },
  };
}

function response(): TrackeurEvent {
  return {
    id: ID,
    timestamp: TIMESTAMP,
    kind: 'response',
    data: {
      method: 'GET',
      path: '/api/users',
      statusCode: 200,
      durationMs: 12,
    },
  };
}

function failure(): TrackeurEvent {
  return {
    id: ID,
    timestamp: TIMESTAMP,
    kind: 'error',
    data: {
      name: 'TypeError',
      message: 'cannot read property\n  at handler',
      stack: 'TypeError: cannot read property\n    at handler (app.ts:1:1)',
    },
  };
}

function auth(): TrackeurEvent {
  return {
    id: ID,
    timestamp: TIMESTAMP,
    kind: 'auth',
    data: { action: 'login', success: false, userId: 'ada' },
  };
}

function security(
  severity: 'low' | 'medium' | 'high' | 'critical' = 'high',
): TrackeurEvent {
  return {
    id: ID,
    timestamp: TIMESTAMP,
    kind: 'security',
    data: { attackType: 'brute_force', severity, ip: '1.2.3.4' },
  };
}

function hasAnsi(value: string): boolean {
  return value.includes(`${ESC}[`);
}

function stripAnsi(value: string): string {
  const pattern = new RegExp(`${ESC}\\[[0-9;]*m`, 'g');
  return value.replace(pattern, '');
}

function withNoColor(value: string | undefined, run: () => void): void {
  const previous = process.env.NO_COLOR;
  if (value === undefined) {
    delete process.env.NO_COLOR;
  } else {
    process.env.NO_COLOR = value;
  }
  try {
    run();
  } finally {
    if (previous === undefined) {
      delete process.env.NO_COLOR;
    } else {
      process.env.NO_COLOR = previous;
    }
  }
}

function setTty(stream: NodeJS.WriteStream, value: boolean): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(stream, 'isTTY');
  Object.defineProperty(stream, 'isTTY', { configurable: true, value });
  return () => {
    if (descriptor) {
      Object.defineProperty(stream, 'isTTY', descriptor);
      return;
    }
    Reflect.deleteProperty(stream, 'isTTY');
  };
}

function withTty(value: boolean, run: () => void): void {
  const restoreOut = setTty(process.stdout, value);
  const restoreErr = setTty(process.stderr, value);
  try {
    run();
  } finally {
    restoreOut();
    restoreErr();
  }
}

describe('consoleTransport', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('se nomme console', () => {
    expect(consoleTransport().name).toBe('console');
  });

  it('affiche une requête en pretty', () => {
    const { output, lines } = capture();

    consoleTransport({ output }).send(request());

    expect(lines.log).toEqual([`${TIME} request GET /api/users`]);
    expect(lines.warn).toEqual([]);
    expect(lines.error).toEqual([]);
  });

  it('affiche l’appareil sur une requête', () => {
    const { output, lines } = capture();
    const event = request();
    if (event.kind !== 'request') {
      throw new Error('expected a request');
    }

    consoleTransport({ output }).send({
      ...event,
      data: {
        ...event.data,
        client: {
          isBot: false,
          device: { type: 'mobile', os: 'Android', browser: 'Chrome' },
        },
      },
    });

    expect(lines.log).toEqual([
      `${TIME} request GET /api/users mobile Android Chrome`,
    ]);
  });

  it('affiche le pays et la ville sur une requête', () => {
    const { output, lines } = capture();
    const event = request();
    if (event.kind !== 'request') {
      throw new Error('expected a request');
    }

    consoleTransport({ output }).send({
      ...event,
      data: {
        ...event.data,
        client: {
          isBot: false,
          device: { type: 'unknown' },
          geo: { countryCode: 'BJ', city: 'Cotonou' },
        },
      },
    });

    expect(lines.log).toEqual([`${TIME} request GET /api/users BJ Cotonou`]);
  });

  it('affiche une réponse en pretty', () => {
    const { output, lines } = capture();

    consoleTransport({ output }).send(response());

    expect(lines.log).toEqual([`${TIME} response GET /api/users 200 12ms`]);
  });

  it('affiche une erreur en pretty sur une seule ligne', () => {
    const { output, lines } = capture();

    consoleTransport({ output }).send(failure());

    expect(lines.error).toEqual([
      `${TIME} error TypeError: cannot read property at handler`,
    ]);
    expect(lines.error[0]).not.toContain('app.ts');
  });

  it('affiche une authentification en pretty', () => {
    const { output, lines } = capture();

    consoleTransport({ output }).send(auth());

    expect(lines.log).toEqual([`${TIME} auth login failure ada`]);
  });

  it('affiche un événement de sécurité en pretty', () => {
    const { output, lines } = capture();

    consoleTransport({ output }).send(security('low'));

    expect(lines.warn).toEqual([`${TIME} security brute_force low 1.2.3.4`]);
  });

  it('écrit une ligne JSON valide par événement', () => {
    const { output, lines } = capture();
    const event = response();

    consoleTransport({ format: 'json', colors: true, output }).send(event);

    expect(lines.log).toHaveLength(1);
    const line = lines.log[0] ?? '';
    expect(line).not.toContain('\n');
    expect(hasAnsi(line)).toBe(false);
    expect(JSON.parse(line)).toEqual(event);
  });

  it('n’ajoute pas de couleur sans TTY', () => {
    const { output, lines } = capture();
    withNoColor(undefined, () => {
      consoleTransport({ output }).send(response());
    });

    expect(hasAnsi(lines.log[0] ?? '')).toBe(false);

    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    withTty(false, () => {
      withNoColor(undefined, () => {
        consoleTransport().send(response());
      });
    });

    const printed = String(log.mock.calls[0]?.[0]);
    expect(hasAnsi(printed)).toBe(false);
    expect(printed).toBe(`${TIME} response GET /api/users 200 12ms`);
  });

  it('n’ajoute pas de couleur quand NO_COLOR est défini', () => {
    const { output, lines } = capture();
    withNoColor('1', () => {
      consoleTransport({ colors: true, output }).send(response());
    });

    expect(hasAnsi(lines.log[0] ?? '')).toBe(false);

    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    withTty(true, () => {
      withNoColor('1', () => {
        consoleTransport().send(response());
      });
    });

    expect(hasAnsi(String(log.mock.calls[0]?.[0]))).toBe(false);
  });

  it('colore le pretty sur un TTY sans NO_COLOR', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    withTty(true, () => {
      withNoColor(undefined, () => {
        consoleTransport().send(response());
      });
    });

    const printed = String(log.mock.calls[0]?.[0]);
    expect(hasAnsi(printed)).toBe(true);
    expect(stripAnsi(printed)).toBe(`${TIME} response GET /api/users 200 12ms`);
  });

  it('envoie request, response et auth sur log, security sur warn et error sur error', () => {
    const { output, lines } = capture();
    const transport = consoleTransport({ output });

    transport.send(request());
    transport.send(response());
    transport.send(auth());
    transport.send(security('medium'));
    transport.send(failure());

    expect(lines.log).toHaveLength(3);
    expect(lines.warn).toHaveLength(1);
    expect(lines.warn[0]).toContain('security brute_force medium');
    expect(lines.error).toHaveLength(1);
    expect(lines.error[0]).toContain('error TypeError:');
  });

  it('envoie la sécurité high et critical sur error', () => {
    const { output, lines } = capture();
    const transport = consoleTransport({ output });

    transport.send(security('high'));
    transport.send(security('critical'));

    expect(lines.warn).toEqual([]);
    expect(lines.error).toEqual([
      `${TIME} security brute_force high 1.2.3.4`,
      `${TIME} security brute_force critical 1.2.3.4`,
    ]);
  });

  it('filtre les événements sous minLevel', () => {
    const { output, lines } = capture();
    const transport = consoleTransport({ minLevel: 'error', output });

    transport.send(request());
    transport.send(security('low'));
    transport.send(security('critical'));
    transport.send(failure());

    expect(lines.log).toEqual([]);
    expect(lines.warn).toEqual([]);
    expect(lines.error).toHaveLength(2);
  });
});
