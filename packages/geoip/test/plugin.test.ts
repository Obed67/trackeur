import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createTrackeur,
  type TrackeurEvent,
  type Transport,
} from '@trackeur/core';
import { Reader, type Response } from 'maxmind';
import { afterEach, describe, expect, it } from 'vitest';
import { geoipPlugin } from '../src/plugin.js';

const fixtures = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'fixtures',
);
const cityDbPath = path.join(fixtures, 'GeoIP2-City-Test.mmdb');
const asnDbPath = path.join(fixtures, 'GeoLite2-ASN-Test.mmdb');

const CITY_IP = '89.160.20.112';
const ASN_IP = '1.128.0.0';

describe('geoipPlugin', () => {
  afterEach(() => {
    restoreGet();
  });

  it('remplit le pays, la ville et l’ASN depuis les bases de test', async () => {
    const { transport, events } = memory();
    const trackeur = createTrackeur({
      transport,
      plugins: [geoipPlugin({ cityDbPath, asnDbPath })],
    });

    trackeur.capture({ kind: 'request', data: { ip: CITY_IP } });
    trackeur.capture({ kind: 'request', data: { ip: ASN_IP } });
    trackeur.capture({
      kind: 'request',
      data: { ip: `::ffff:${CITY_IP}` },
    });
    await trackeur.flush();

    expect(events[0]?.data).toMatchObject({
      ip: CITY_IP,
      client: {
        ipVersion: 4,
        isPrivate: false,
        geo: {
          country: 'Sweden',
          countryCode: 'SE',
          city: 'Linköping',
          asn: 29518,
        },
      },
    });
    expect(events[1]?.data).toMatchObject({
      ip: ASN_IP,
      client: {
        geo: { asn: 1221 },
      },
    });
    expect(events[2]?.data).toMatchObject({
      ip: `::ffff:${CITY_IP}`,
      client: {
        geo: { countryCode: 'SE', city: 'Linköping', asn: 29518 },
      },
    });
  });

  it('ignore une IP privée ou absente', async () => {
    const calls = watchGet();
    const { transport, events } = memory();
    const trackeur = createTrackeur({
      transport,
      plugins: [geoipPlugin({ cityDbPath, asnDbPath })],
    });

    trackeur.capture({ kind: 'request', data: { ip: '10.1.2.3' } });
    trackeur.capture({ kind: 'request', data: { path: '/health' } });
    await trackeur.flush();

    expect(calls.count).toBe(0);
    expect(events[0]?.data).toMatchObject({
      ip: '10.1.2.3',
      client: { isPrivate: true },
    });
    expect(events[0]?.data).not.toHaveProperty('client.geo');
    expect(events[1]?.data).toEqual({ path: '/health' });
  });

  it('laisse geo vide si la base est absente, sans planter', async () => {
    const warnings: unknown[] = [];
    const { transport, events } = memory();
    const missing = path.join(fixtures, 'missing.mmdb');
    const trackeur = createTrackeur({
      transport,
      onError(error) {
        warnings.push(error);
      },
      plugins: [geoipPlugin({ cityDbPath: missing, asnDbPath: missing })],
    });

    trackeur.capture({ kind: 'request', data: { ip: CITY_IP } });
    trackeur.capture({ kind: 'request', data: { ip: CITY_IP } });
    await trackeur.flush();

    expect(warnings).toHaveLength(1);
    const warning = warnings[0];
    expect(warning).toBeInstanceOf(Error);
    if (warning instanceof Error) {
      expect(warning.message).toContain(missing);
    }
    expect(events[0]?.data).toMatchObject({
      ip: CITY_IP,
      client: { ipVersion: 4, isPrivate: false },
    });
    expect(requestGeo(events[0])).toBeUndefined();
    expect(requestGeo(events[1])).toBeUndefined();
  });

  it('relit le cache au lieu de la base', async () => {
    const calls = watchGet();
    const { transport, events } = memory();
    const trackeur = createTrackeur({
      transport,
      plugins: [geoipPlugin({ cityDbPath, asnDbPath, cacheSize: 2 })],
    });

    trackeur.capture({ kind: 'request', data: { ip: CITY_IP } });
    trackeur.capture({ kind: 'request', data: { ip: CITY_IP } });
    await trackeur.flush();

    expect(calls.count).toBe(2);
    expect(events[0]?.data).toMatchObject({
      client: { geo: { countryCode: 'SE', city: 'Linköping', asn: 29518 } },
    });
    expect(events[1]?.data).toMatchObject({
      client: { geo: { countryCode: 'SE', city: 'Linköping', asn: 29518 } },
    });
  });
});

function requestGeo(event: TrackeurEvent | undefined): unknown {
  return event?.kind === 'request' ? event.data?.client?.geo : undefined;
}

function memory(): { transport: Transport; events: TrackeurEvent[] } {
  const events: TrackeurEvent[] = [];
  return {
    events,
    transport: {
      name: 'memory',
      send(event) {
        events.push(event);
      },
    },
  };
}

const originalGet = Reader.prototype.get;
let watching = false;

function watchGet(): { count: number } {
  const calls = { count: 0 };
  watching = true;
  Reader.prototype.get = function get(this: Reader<Response>, ip: string) {
    calls.count += 1;
    return originalGet.call(this, ip);
  };
  return calls;
}

function restoreGet(): void {
  if (!watching) {
    return;
  }
  Reader.prototype.get = originalGet;
  watching = false;
}
