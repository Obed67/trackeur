import type { TrackeurEvent } from './event.js';

export interface Transport {
  readonly name: string;
  send(event: TrackeurEvent): void | Promise<void>;
}
