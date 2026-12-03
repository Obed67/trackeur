import type { Plugin } from './plugin.js';
import type { RedactOptions } from './redact.js';
import type { Transport } from './transport.js';

export type TrackeurErrorHandler = (error: unknown) => void;

export interface Config {
  readonly serviceName?: string;
  readonly transport?: Transport;
  readonly plugins?: readonly Plugin[];
  readonly onError?: TrackeurErrorHandler;
  readonly redact?: RedactOptions;
  readonly captureUnhandled?: boolean;
}
