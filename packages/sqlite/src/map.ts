import type {
  SecuritySeverity,
  TrackeurEvent,
  TrackeurEventKind,
} from '@trackeur/core';

export interface EventRow {
  readonly id: string;
  readonly timestamp: string;
  readonly type: TrackeurEventKind;
  readonly level: string | null;
  readonly method: string | null;
  readonly route: string | null;
  readonly status: number | null;
  readonly durationMs: number | null;
  readonly ip: string | null;
  readonly country: string | null;
  readonly device: string | null;
  readonly isBot: number | null;
  readonly userId: string | null;
  readonly message: string | null;
  readonly data: string;
}

const KINDS: readonly TrackeurEventKind[] = [
  'request',
  'response',
  'error',
  'auth',
  'security',
];

export function toRow(event: TrackeurEvent): EventRow {
  return {
    id: event.id,
    timestamp: event.timestamp,
    type: event.kind,
    level: levelOf(event),
    method: methodOf(event),
    route: routeOf(event),
    status: statusOf(event),
    durationMs: durationOf(event),
    ip: ipOf(event),
    country: countryOf(event),
    device: deviceOf(event),
    isBot: botOf(event),
    userId: userIdOf(event),
    message: messageOf(event),
    data: JSON.stringify(event),
  };
}

export function fromData(data: string): TrackeurEvent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    throw new Error('Événement SQLite illisible.');
  }
  if (!isEvent(parsed)) {
    throw new Error('Événement SQLite illisible.');
  }
  return parsed;
}

function levelOf(event: TrackeurEvent): string {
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

function securityLevel(severity: SecuritySeverity | undefined): string {
  if (severity === 'high' || severity === 'critical') {
    return 'error';
  }
  return 'warn';
}

function methodOf(event: TrackeurEvent): string | null {
  switch (event.kind) {
    case 'request':
    case 'response':
      return text(event.data?.method);
    case 'error':
    case 'auth':
    case 'security':
      return null;
  }
}

function routeOf(event: TrackeurEvent): string | null {
  switch (event.kind) {
    case 'request':
    case 'response':
      return text(event.data?.path);
    case 'error':
    case 'auth':
    case 'security':
      return null;
  }
}

function statusOf(event: TrackeurEvent): number | null {
  if (event.kind !== 'response') {
    return null;
  }
  const status = event.data?.statusCode;
  return typeof status === 'number' ? status : null;
}

function durationOf(event: TrackeurEvent): number | null {
  if (event.kind !== 'response') {
    return null;
  }
  const duration = event.data?.durationMs;
  return typeof duration === 'number' ? duration : null;
}

function ipOf(event: TrackeurEvent): string | null {
  switch (event.kind) {
    case 'request':
    case 'security':
      return text(event.data?.ip);
    case 'response':
    case 'error':
    case 'auth':
      return null;
  }
}

function countryOf(event: TrackeurEvent): string | null {
  if (event.kind !== 'request') {
    return null;
  }
  return (
    text(event.data?.client?.geo?.countryCode) ??
    text(event.data?.client?.geo?.country) ??
    text(event.data?.country)
  );
}

function deviceOf(event: TrackeurEvent): string | null {
  if (event.kind !== 'request') {
    return null;
  }
  const device = event.data?.client?.device;
  if (device === undefined) {
    return null;
  }
  const parts = [
    device.type === 'unknown' ? undefined : device.type,
    device.os,
    device.browser,
  ].filter((part): part is string => part !== undefined && part.length > 0);
  return parts.length === 0 ? null : parts.join(' ');
}

function botOf(event: TrackeurEvent): number | null {
  if (event.kind !== 'request' || event.data?.client === undefined) {
    return null;
  }
  return event.data.client.isBot ? 1 : 0;
}

function userIdOf(event: TrackeurEvent): string | null {
  const fromUser = text(event.user?.id);
  if (fromUser !== null) {
    return fromUser;
  }
  switch (event.kind) {
    case 'request':
    case 'error':
    case 'auth':
      return text(event.data?.userId);
    case 'response':
    case 'security':
      return null;
  }
}

function messageOf(event: TrackeurEvent): string | null {
  switch (event.kind) {
    case 'error':
      return text(event.data?.message);
    case 'auth':
      return text(event.data?.action);
    case 'security':
      return text(event.data?.attackType);
    case 'request':
    case 'response':
      return null;
  }
}

function text(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function isEvent(value: unknown): value is TrackeurEvent {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  if (!('id' in value) || !('timestamp' in value) || !('kind' in value)) {
    return false;
  }
  return (
    typeof value.id === 'string' &&
    typeof value.timestamp === 'string' &&
    typeof value.kind === 'string' &&
    isKind(value.kind)
  );
}

function isKind(value: string): value is TrackeurEventKind {
  return KINDS.some((kind) => kind === value);
}
