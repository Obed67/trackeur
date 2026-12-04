import type { Config } from './config.js';
import type { TrackeurEvent } from './event.js';

export interface PluginContext {
  readonly config: Config;
  emit(event: TrackeurEvent): void | Promise<void>;
}

export interface Plugin {
  readonly name: string;
  /** `after-enrich` s'exécute une fois `client` posé. Les autres plugins passent avant. */
  readonly stage?: 'after-enrich';
  setup?(context: PluginContext): void | Promise<void>;
  beforeSend?(
    event: TrackeurEvent,
  ): TrackeurEvent | null | Promise<TrackeurEvent | null>;
}
