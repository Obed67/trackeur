import { classifyIp } from './classify-ip.js';
import { parseUserAgent } from './parse-user-agent.js';
import type { EnrichOptions } from './types/config.js';
import type { ClientInfo, TrackeurEvent } from './types/event.js';
import type { Plugin } from './types/plugin.js';

const UNKNOWN_DEVICE = { type: 'unknown' } as const;

export function enrichPlugin(options: EnrichOptions = {}): Plugin {
  const enabled = options.enabled !== false;
  const anonymizeIp = options.anonymizeIp === true;

  return {
    name: 'enrich',
    beforeSend(event) {
      if (!enabled || event.kind !== 'request') {
        return event;
      }

      try {
        return enrichRequest(event, anonymizeIp);
      } catch {
        return event;
      }
    },
  };
}

function enrichRequest(
  event: Extract<TrackeurEvent, { kind: 'request' }>,
  anonymizeIp: boolean,
): TrackeurEvent {
  const ip = text(event.data?.ip);
  const userAgent = text(event.data?.userAgent);
  if (ip === undefined && userAgent === undefined) {
    return event;
  }

  const parsed =
    userAgent === undefined
      ? { isBot: false, device: UNKNOWN_DEVICE }
      : parseUserAgent(userAgent);
  const address = ip === undefined ? undefined : classifyIp(ip);
  const geo = event.data?.client?.geo;
  const client: ClientInfo = {
    ...(address !== undefined ? { ipVersion: address.version } : {}),
    ...(address !== undefined ? { isPrivate: address.isPrivate } : {}),
    ...(address !== undefined && anonymizeIp
      ? { ipAnonymized: address.anonymized }
      : {}),
    device: parsed.device,
    isBot: parsed.isBot,
    ...(geo !== undefined ? { geo } : {}),
  };

  return {
    ...event,
    data: {
      ...event.data,
      client,
    },
  };
}

function text(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
