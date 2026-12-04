import type {
  ClientInfo,
  SecuritySeverity,
  TrackeurEvent,
} from './types/event.js';
import type { Transport } from './types/transport.js';

export type ConsoleFormat = 'pretty' | 'json';

export type ConsoleLevel = 'log' | 'warn' | 'error';

export interface ConsoleOutput {
  log(message: string): void;
  warn(message: string): void;
  error(message: string): void;
}

export interface ConsoleTransportOptions {
  readonly format?: ConsoleFormat;
  readonly minLevel?: ConsoleLevel;
  readonly colors?: boolean;
  readonly output?: ConsoleOutput;
}

const LEVEL_RANK: Record<ConsoleLevel, number> = {
  log: 0,
  warn: 1,
  error: 2,
};

const DIM = '2';
const RED = '31';
const GREEN = '32';
const YELLOW = '33';
const MAGENTA = '35';
const CYAN = '36';

const defaultOutput: ConsoleOutput = {
  log(message) {
    console.log(message);
  },
  warn(message) {
    console.warn(message);
  },
  error(message) {
    console.error(message);
  },
};

export function consoleTransport(
  options: ConsoleTransportOptions = {},
): Transport {
  const format = options.format ?? 'pretty';
  const minLevel = options.minLevel ?? 'log';
  const output = options.output ?? defaultOutput;
  const customOutput = options.output !== undefined;

  return {
    name: 'console',
    send(event) {
      const level = levelOf(event);
      if (LEVEL_RANK[level] < LEVEL_RANK[minLevel]) {
        return;
      }

      const message =
        format === 'json'
          ? JSON.stringify(event)
          : formatPretty(event, useColors(options.colors, level, customOutput));

      output[level](message);
    },
  };
}

function levelOf(event: TrackeurEvent): ConsoleLevel {
  switch (event.kind) {
    case 'error':
      return 'error';
    case 'security':
      return securityLevel(event.data?.severity);
    case 'request':
    case 'response':
    case 'auth':
      return 'log';
  }
}

function securityLevel(severity: SecuritySeverity | undefined): ConsoleLevel {
  if (severity === 'high' || severity === 'critical') {
    return 'error';
  }
  return 'warn';
}

function useColors(
  colors: boolean | undefined,
  level: ConsoleLevel,
  customOutput: boolean,
): boolean {
  if (colors === false || noColor()) {
    return false;
  }
  if (colors === true) {
    return true;
  }
  return destinationIsTTY(level, customOutput);
}

function noColor(): boolean {
  const value = process.env.NO_COLOR;
  return value !== undefined && value !== '';
}

function destinationIsTTY(level: ConsoleLevel, customOutput: boolean): boolean {
  if (customOutput) {
    return false;
  }
  const stream = level === 'log' ? process.stdout : process.stderr;
  return stream.isTTY === true;
}

function formatPretty(event: TrackeurEvent, colors: boolean): string {
  const time = paint(formatClock(event.timestamp), DIM, colors);
  const kind = paint(event.kind, kindColor(event), colors);
  const details = formatDetails(event);
  if (details === '') {
    return `${time} ${kind}`;
  }
  return `${time} ${kind} ${details}`;
}

function kindColor(event: TrackeurEvent): string {
  switch (event.kind) {
    case 'error':
      return RED;
    case 'security':
      return levelOf(event) === 'error' ? RED : YELLOW;
    case 'response':
      return GREEN;
    case 'auth':
      return MAGENTA;
    case 'request':
      return CYAN;
  }
}

function formatDetails(event: TrackeurEvent): string {
  switch (event.kind) {
    case 'request':
      return join(
        clean(event.data?.method),
        clean(event.data?.path),
        formatDevice(event.data?.client),
        formatPlace(event.data?.client),
      );
    case 'response':
      return join(
        clean(event.data?.method),
        clean(event.data?.path),
        event.data?.statusCode === undefined
          ? undefined
          : String(event.data.statusCode),
        event.data?.durationMs === undefined
          ? undefined
          : `${event.data.durationMs}ms`,
      );
    case 'error':
      return formatError(event.data?.name, event.data?.message);
    case 'auth':
      return join(
        clean(event.data?.action),
        outcome(event.data?.success),
        clean(event.data?.userId),
      );
    case 'security':
      return join(
        clean(event.data?.attackType),
        clean(event.data?.severity),
        clean(event.data?.ip),
      );
  }
}

function formatPlace(client: ClientInfo | undefined): string | undefined {
  const summary = join(
    clean(client?.geo?.countryCode),
    clean(client?.geo?.city),
  );
  return summary === '' ? undefined : summary;
}

function formatDevice(client: ClientInfo | undefined): string | undefined {
  if (client === undefined) {
    return undefined;
  }
  const type =
    client.device.type === 'unknown' ? undefined : client.device.type;
  const summary = join(
    type,
    clean(client.device.os),
    clean(client.device.browser),
  );
  return summary === '' ? undefined : summary;
}

function formatError(
  name: string | undefined,
  message: string | undefined,
): string {
  const errorName = clean(name);
  const errorMessage = singleLine(message);
  if (errorName && errorMessage) {
    return `${errorName}: ${errorMessage}`;
  }
  return errorName ?? errorMessage ?? '';
}

function outcome(success: boolean | undefined): string | undefined {
  if (success === undefined) {
    return undefined;
  }
  return success ? 'success' : 'failure';
}

function formatClock(timestamp: string): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return '--:--:--';
  }
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${hours}:${minutes}:${seconds}`;
}

function join(...parts: readonly (string | undefined)[]): string {
  return parts.filter((part) => part !== undefined && part !== '').join(' ');
}

function clean(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function singleLine(value: string | undefined): string | undefined {
  const trimmed = clean(value);
  if (trimmed === undefined) {
    return undefined;
  }
  return trimmed.replace(/\s+/g, ' ');
}

function paint(text: string, code: string, colors: boolean): string {
  if (!colors) {
    return text;
  }
  return `\u001b[${code}m${text}\u001b[0m`;
}
