import { existsSync, readFileSync } from 'node:fs';
import {
  classifyIp,
  type ClientGeo,
  type Plugin,
  type TrackeurEvent,
} from '@trackeur/core';
import {
  Reader,
  type AsnResponse,
  type CityResponse,
  type Response,
} from 'maxmind';
import { LruCache } from './lru.js';

const DEFAULT_CACHE_SIZE = 10_000;

export interface GeoipPluginOptions {
  readonly cityDbPath: string;
  readonly asnDbPath?: string;
  readonly cacheSize?: number;
}

interface GeoReaders {
  readonly city?: Reader<CityResponse>;
  readonly asn?: Reader<AsnResponse>;
}

export function geoipPlugin(options: GeoipPluginOptions): Plugin {
  const cache = new LruCache<ClientGeo | null>(
    options.cacheSize ?? DEFAULT_CACHE_SIZE,
  );
  let readers: GeoReaders = {};

  return {
    name: 'geoip',
    stage: 'after-enrich',
    setup(context) {
      const opened = openReaders(options);
      readers = opened.readers;
      if (opened.missing.length === 0) {
        return;
      }
      warn(
        context.config.onError,
        new Error(`Base GeoIP introuvable : ${opened.missing.join(', ')}`),
      );
    },
    beforeSend(event) {
      if (event.kind !== 'request' || readers.city === undefined) {
        return event;
      }
      const ip = publicIp(event.data?.ip);
      if (ip === undefined) {
        return event;
      }
      try {
        const geo = lookup(readers, cache, ip);
        return geo === undefined ? event : withGeo(event, geo);
      } catch {
        return event;
      }
    },
  };
}

function openReaders(options: GeoipPluginOptions): {
  readers: GeoReaders;
  missing: string[];
} {
  const missing: string[] = [];
  const city = openDatabase<CityResponse>(options.cityDbPath, missing);
  const asn =
    options.asnDbPath === undefined
      ? undefined
      : openDatabase<AsnResponse>(options.asnDbPath, missing);
  return {
    readers: {
      ...(city !== undefined ? { city } : {}),
      ...(asn !== undefined ? { asn } : {}),
    },
    missing,
  };
}

function openDatabase<T extends Response>(
  filePath: string,
  missing: string[],
): Reader<T> | undefined {
  if (!existsSync(filePath)) {
    missing.push(filePath);
    return undefined;
  }
  try {
    return new Reader<T>(readFileSync(filePath));
  } catch {
    missing.push(filePath);
    return undefined;
  }
}

function lookup(
  readers: GeoReaders,
  cache: LruCache<ClientGeo | null>,
  ip: string,
): ClientGeo | undefined {
  if (cache.has(ip)) {
    return cache.get(ip) ?? undefined;
  }
  const geo = readGeo(readers, ip);
  cache.set(ip, geo ?? null);
  return geo;
}

function readGeo(readers: GeoReaders, ip: string): ClientGeo | undefined {
  const city = readers.city?.get(ip) ?? null;
  const asn = readers.asn?.get(ip) ?? null;
  const country = englishName(city?.country?.names);
  const countryCode = text(city?.country?.iso_code);
  const cityName = englishName(city?.city?.names);
  const number = asnNumber(asn?.autonomous_system_number);
  if (
    country === undefined &&
    countryCode === undefined &&
    cityName === undefined &&
    number === undefined
  ) {
    return undefined;
  }
  return {
    ...(country !== undefined ? { country } : {}),
    ...(countryCode !== undefined ? { countryCode } : {}),
    ...(cityName !== undefined ? { city: cityName } : {}),
    ...(number !== undefined ? { asn: number } : {}),
  };
}

function withGeo(event: TrackeurEvent, geo: ClientGeo): TrackeurEvent {
  if (event.kind !== 'request') {
    return event;
  }
  const current = event.data?.client;
  return {
    ...event,
    data: {
      ...event.data,
      client: current
        ? { ...current, geo }
        : { device: { type: 'unknown' }, isBot: false, geo },
    },
  };
}

function publicIp(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(trimmed);
  const candidate = mapped?.[1] ?? trimmed;
  const classified = classifyIp(candidate);
  if (classified === undefined || classified.isPrivate) {
    return undefined;
  }
  return candidate;
}

function englishName(
  names: { readonly en?: string } | undefined,
): string | undefined {
  return text(names?.en);
}

function text(value: string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function asnNumber(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isInteger(value)
    ? value
    : undefined;
}

function warn(
  onError: ((error: unknown) => void) | undefined,
  error: Error,
): void {
  if (!onError) {
    console.warn(error);
    return;
  }
  try {
    onError(error);
  } catch (notifyError) {
    console.warn(notifyError);
  }
}
