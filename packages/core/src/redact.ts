import type { RedactOptions } from './types/redact.js';

export const DEFAULT_REDACT_KEYS = [
  'password',
  'passwd',
  'secret',
  'token',
  'access_token',
  'refresh_token',
  'apiKey',
  'api_key',
  'authorization',
  'cookie',
  'set-cookie',
  'session',
  'creditCard',
  'cvv',
  'otp',
] as const;

export const DEFAULT_REDACT_REPLACEMENT = '[REDACTED]';

const BEARER = /Bearer\s+\S+/gi;
const JWT = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;
const CARD = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;

interface ResolvedRedact {
  readonly keys: ReadonlySet<string>;
  readonly replacement: string;
}

export function redact<T>(value: T, options?: RedactOptions): T {
  if (options?.enabled === false) {
    return value;
  }

  return walk(value, resolve(options), new WeakMap()) as T;
}

function resolve(options: RedactOptions | undefined): ResolvedRedact {
  const keys = new Set<string>(
    DEFAULT_REDACT_KEYS.map((key) => key.toLowerCase()),
  );

  for (const key of options?.keys ?? []) {
    keys.add(key.toLowerCase());
  }

  return {
    keys,
    replacement: options?.replacement ?? DEFAULT_REDACT_REPLACEMENT,
  };
}

function walk(
  value: unknown,
  settings: ResolvedRedact,
  seen: WeakMap<object, unknown>,
): unknown {
  if (typeof value === 'string') {
    return redactString(value, settings.replacement);
  }

  if (typeof value !== 'object' || value === null) {
    return value;
  }

  const existing = seen.get(value);
  if (existing !== undefined) {
    return existing;
  }

  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    seen.set(value, copy);
    for (const item of value) {
      copy.push(walk(item, settings, seen));
    }
    return copy;
  }

  if (!isPlainObject(value)) {
    return value;
  }

  const copy: Record<string, unknown> = {};
  seen.set(value, copy);

  for (const key of Object.keys(value)) {
    const child = value[key];
    copy[key] = settings.keys.has(key.toLowerCase())
      ? settings.replacement
      : walk(child, settings, seen);
  }

  return copy;
}

function isPlainObject(value: object): value is Record<string, unknown> {
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function redactString(value: string, replacement: string): string {
  BEARER.lastIndex = 0;
  JWT.lastIndex = 0;
  CARD.lastIndex = 0;

  return value
    .replace(BEARER, replacement)
    .replace(JWT, replacement)
    .replace(CARD, (match) => {
      const digits = match.replace(/\D/g, '');
      if (digits.length < 13 || digits.length > 19 || !passesLuhn(digits)) {
        return match;
      }
      return replacement;
    });
}

function passesLuhn(digits: string): boolean {
  let sum = 0;
  let double = false;

  for (let index = digits.length - 1; index >= 0; index -= 1) {
    const char = digits[index];
    if (char === undefined) {
      continue;
    }

    let digit = char.charCodeAt(0) - 48;
    if (double) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }

    sum += digit;
    double = !double;
  }

  return sum % 10 === 0;
}
