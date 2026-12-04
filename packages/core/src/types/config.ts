import type { Plugin } from './plugin.js';
import type { RedactOptions } from './redact.js';
import type { ScopeStorage } from './scope.js';
import type { Transport } from './transport.js';

export type TrackeurErrorHandler = (error: unknown) => void;

export interface EnrichOptions {
  readonly enabled?: boolean;
  readonly anonymizeIp?: boolean;
}

export interface UserOptions {
  readonly hashEmail?: boolean;
  readonly fields?: readonly string[];
}

export interface Config {
  readonly serviceName?: string;
  readonly transport?: Transport;
  readonly plugins?: readonly Plugin[];
  readonly onError?: TrackeurErrorHandler;
  readonly redact?: RedactOptions;
  readonly captureUnhandled?: boolean;
  readonly enrich?: EnrichOptions;
  readonly user?: UserOptions;
  readonly scopeStorage?: ScopeStorage;
}
