import { consoleTransport } from '@trackeur/core';
import { createNextTrackeur } from '@trackeur/next';

export const trackeur = createNextTrackeur({
  serviceName: 'example-next',
  transport: consoleTransport({ format: 'pretty' }),
});
