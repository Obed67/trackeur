import type { ErrorCaptureContext, ErrorEventData } from './types/event.js';

const MAX_CAUSES = 5;
const DEDUP_WINDOW_MS = 1000;

export function normalizeError(value: unknown): ErrorEventData {
  if (value instanceof Error) {
    return errorData(value.name, value.message, value.stack, causeChain(value));
  }

  if (typeof value === 'string') {
    return errorData('Error', value, undefined, undefined);
  }

  if (typeof value === 'object' && value !== null) {
    const name = readString(value, 'name') ?? 'Error';
    const message = readString(value, 'message') ?? safeStringify(value);
    return errorData(
      name,
      message,
      readString(value, 'stack'),
      causeChain(value),
    );
  }

  return errorData('Error', String(value), undefined, undefined);
}

export function withErrorContext(
  data: ErrorEventData,
  context: ErrorCaptureContext | undefined,
): ErrorEventData {
  if (context === undefined) {
    return data;
  }

  return {
    ...data,
    ...(context.requestId ? { requestId: context.requestId } : {}),
    ...(context.userId ? { userId: context.userId } : {}),
    ...(context.tags ? { tags: [...context.tags] } : {}),
  };
}

export function createErrorDeduper(
  now: () => number = Date.now,
): (data: ErrorEventData) => boolean {
  const seen = new Map<string, number>();

  return (data) => {
    const at = now();
    for (const [key, seenAt] of seen) {
      if (at - seenAt >= DEDUP_WINDOW_MS) {
        seen.delete(key);
      }
    }

    const key = fingerprint(data);
    const previous = seen.get(key);
    if (previous !== undefined && at - previous < DEDUP_WINDOW_MS) {
      return true;
    }

    seen.set(key, at);
    return false;
  };
}

function errorData(
  name: string,
  message: string,
  stack: string | undefined,
  cause: string | undefined,
): ErrorEventData {
  return {
    name: name.length > 0 ? name : 'Error',
    message,
    ...(stack !== undefined ? { stack } : {}),
    ...(cause !== undefined ? { cause } : {}),
  };
}

function causeChain(value: unknown): string | undefined {
  const lines: string[] = [];
  const seen = new Set<object>();
  let current = readCause(value);

  while (current !== undefined && lines.length < MAX_CAUSES) {
    if (typeof current === 'object' && current !== null) {
      if (seen.has(current)) {
        break;
      }
      seen.add(current);
    }
    lines.push(describeCause(current));
    current = readCause(current);
  }

  return lines.length > 0 ? lines.join('\n') : undefined;
}

function describeCause(value: unknown): string {
  if (value instanceof Error) {
    return value.message.length > 0
      ? `${value.name}: ${value.message}`
      : value.name;
  }

  if (typeof value === 'string') {
    return value;
  }

  if (typeof value === 'object' && value !== null) {
    const name = readString(value, 'name');
    const message = readString(value, 'message');
    if (name && message) {
      return `${name}: ${message}`;
    }
    if (message) {
      return message;
    }
    if (name) {
      return name;
    }
    return safeStringify(value);
  }

  return String(value);
}

function readCause(value: unknown): unknown {
  if (typeof value !== 'object' || value === null || !('cause' in value)) {
    return undefined;
  }
  return value.cause;
}

function readString(value: object, key: string): string | undefined {
  const record = value as Record<string, unknown>;
  const child = record[key];
  return typeof child === 'string' ? child : undefined;
}

function safeStringify(value: object): string {
  try {
    const json = JSON.stringify(value);
    if (typeof json === 'string') {
      return json;
    }
  } catch {
    // Objet circulaire ou valeur non sérialisable.
  }
  return Object.prototype.toString.call(value);
}

function fingerprint(data: ErrorEventData): string {
  const firstLine = data.stack?.split('\n')[0] ?? '';
  return `${data.name ?? ''}\0${data.message ?? ''}\0${firstLine}`;
}
