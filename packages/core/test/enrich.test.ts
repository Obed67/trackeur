import { describe, expect, it } from 'vitest';
import { classifyIp } from '../src/classify-ip.js';
import { createTrackeur } from '../src/create-trackeur.js';
import {
  parseUserAgent,
  type ParsedUserAgent,
} from '../src/parse-user-agent.js';
import type { DeviceType, TrackeurEvent } from '../src/types/event.js';
import type { Transport } from '../src/types/transport.js';

interface AgentCase {
  readonly label: string;
  readonly ua: string;
  readonly type: DeviceType;
  readonly os?: string;
  readonly osVersion?: string;
  readonly browser?: string;
  readonly browserVersion?: string;
  readonly isBot: boolean;
}

const AGENTS: readonly AgentCase[] = [
  {
    label: 'Chrome Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
    type: 'desktop',
    os: 'Windows',
    osVersion: '10.0',
    browser: 'Chrome',
    browserVersion: '122.0.0.0',
    isBot: false,
  },
  {
    label: 'Edge Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 Edg/122.0.2365.66',
    type: 'desktop',
    os: 'Windows',
    osVersion: '10.0',
    browser: 'Edge',
    browserVersion: '122.0.2365.66',
    isBot: false,
  },
  {
    label: 'Firefox Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:123.0) Gecko/20100101 Firefox/123.0',
    type: 'desktop',
    os: 'Windows',
    osVersion: '10.0',
    browser: 'Firefox',
    browserVersion: '123.0',
    isBot: false,
  },
  {
    label: 'Safari macOS',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.3 Safari/605.1.15',
    type: 'desktop',
    os: 'macOS',
    osVersion: '10.15.7',
    browser: 'Safari',
    browserVersion: '17.3',
    isBot: false,
  },
  {
    label: 'Chrome macOS',
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.6167.85 Safari/537.36',
    type: 'desktop',
    os: 'macOS',
    osVersion: '10.15.7',
    browser: 'Chrome',
    browserVersion: '121.0.6167.85',
    isBot: false,
  },
  {
    label: 'Opera Windows',
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36 OPR/107.0.5045.36',
    type: 'desktop',
    os: 'Windows',
    osVersion: '10.0',
    browser: 'Opera',
    browserVersion: '107.0.5045.36',
    isBot: false,
  },
  {
    label: 'Firefox Linux',
    ua: 'Mozilla/5.0 (X11; Linux x86_64; rv:122.0) Gecko/20100101 Firefox/122.0',
    type: 'desktop',
    os: 'Linux',
    browser: 'Firefox',
    browserVersion: '122.0',
    isBot: false,
  },
  {
    label: 'Chrome Linux',
    ua: 'Mozilla/5.0 (X11; Ubuntu; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.224 Safari/537.36',
    type: 'desktop',
    os: 'Linux',
    browser: 'Chrome',
    browserVersion: '120.0.6099.224',
    isBot: false,
  },
  {
    label: 'Chrome Android',
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.6167.178 Mobile Safari/537.36',
    type: 'mobile',
    os: 'Android',
    osVersion: '14',
    browser: 'Chrome',
    browserVersion: '121.0.6167.178',
    isBot: false,
  },
  {
    label: 'Samsung Internet',
    ua: 'Mozilla/5.0 (Linux; Android 13; SAMSUNG SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36',
    type: 'mobile',
    os: 'Android',
    osVersion: '13',
    browser: 'Samsung Internet',
    browserVersion: '23.0',
    isBot: false,
  },
  {
    label: 'Safari iPhone',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
    type: 'mobile',
    os: 'iOS',
    osVersion: '17.4',
    browser: 'Safari',
    browserVersion: '17.4',
    isBot: false,
  },
  {
    label: 'Chrome iPhone',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_3_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/121.0.6167.171 Mobile/15E148 Safari/604.1',
    type: 'mobile',
    os: 'iOS',
    osVersion: '17.3.1',
    browser: 'Chrome',
    browserVersion: '121.0.6167.171',
    isBot: false,
  },
  {
    label: 'Firefox iPhone',
    ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/123.2 Mobile/15E148 Safari/605.1.15',
    type: 'mobile',
    os: 'iOS',
    osVersion: '17.2',
    browser: 'Firefox',
    browserVersion: '123.2',
    isBot: false,
  },
  {
    label: 'Edge Android',
    ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.6167.178 Mobile Safari/537.36 EdgA/121.0.2277.138',
    type: 'mobile',
    os: 'Android',
    osVersion: '14',
    browser: 'Edge',
    browserVersion: '121.0.2277.138',
    isBot: false,
  },
  {
    label: 'Safari iPad',
    ua: 'Mozilla/5.0 (iPad; CPU OS 17_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.3 Mobile/15E148 Safari/604.1',
    type: 'tablet',
    os: 'iOS',
    osVersion: '17.3',
    browser: 'Safari',
    browserVersion: '17.3',
    isBot: false,
  },
  {
    label: 'Chrome Android tablet',
    ua: 'Mozilla/5.0 (Linux; Android 13; SM-X900) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.6099.230 Safari/537.36',
    type: 'tablet',
    os: 'Android',
    osVersion: '13',
    browser: 'Chrome',
    browserVersion: '120.0.6099.230',
    isBot: false,
  },
  {
    label: 'Googlebot',
    ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
    type: 'bot',
    browser: 'Googlebot',
    browserVersion: '2.1',
    isBot: true,
  },
  {
    label: 'Bingbot',
    ua: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
    type: 'bot',
    browser: 'Bingbot',
    browserVersion: '2.0',
    isBot: true,
  },
  {
    label: 'curl',
    ua: 'curl/8.4.0',
    type: 'bot',
    browser: 'curl',
    browserVersion: '8.4.0',
    isBot: true,
  },
  {
    label: 'wget',
    ua: 'Wget/1.21.4',
    type: 'bot',
    browser: 'wget',
    browserVersion: '1.21.4',
    isBot: true,
  },
  {
    label: 'python-requests',
    ua: 'python-requests/2.31.0',
    type: 'bot',
    browser: 'python-requests',
    browserVersion: '2.31.0',
    isBot: true,
  },
  {
    label: 'Postman',
    ua: 'PostmanRuntime/7.36.1',
    type: 'bot',
    browser: 'Postman',
    browserVersion: '7.36.1',
    isBot: true,
  },
];

interface IpCase {
  readonly value: string;
  readonly version: 4 | 6;
  readonly isPrivate: boolean;
  readonly anonymized: string;
}

const ADDRESSES: readonly IpCase[] = [
  { value: '8.8.8.8', version: 4, isPrivate: false, anonymized: '8.8.8.0' },
  {
    value: '203.0.113.45',
    version: 4,
    isPrivate: false,
    anonymized: '203.0.113.0',
  },
  { value: '10.1.2.3', version: 4, isPrivate: true, anonymized: '10.1.2.0' },
  {
    value: '172.16.5.9',
    version: 4,
    isPrivate: true,
    anonymized: '172.16.5.0',
  },
  {
    value: '172.31.255.4',
    version: 4,
    isPrivate: true,
    anonymized: '172.31.255.0',
  },
  {
    value: '172.32.0.4',
    version: 4,
    isPrivate: false,
    anonymized: '172.32.0.0',
  },
  {
    value: '192.168.1.20',
    version: 4,
    isPrivate: true,
    anonymized: '192.168.1.0',
  },
  { value: '127.0.0.1', version: 4, isPrivate: true, anonymized: '127.0.0.0' },
  {
    value: '169.254.8.1',
    version: 4,
    isPrivate: true,
    anonymized: '169.254.8.0',
  },
  {
    value: '100.64.1.2',
    version: 4,
    isPrivate: true,
    anonymized: '100.64.1.0',
  },
  {
    value: '100.127.0.9',
    version: 4,
    isPrivate: true,
    anonymized: '100.127.0.0',
  },
  {
    value: '100.63.0.9',
    version: 4,
    isPrivate: false,
    anonymized: '100.63.0.0',
  },
  {
    value: '100.128.0.9',
    version: 4,
    isPrivate: false,
    anonymized: '100.128.0.0',
  },
  {
    value: '::ffff:203.0.113.8',
    version: 4,
    isPrivate: false,
    anonymized: '203.0.113.0',
  },
  {
    value: '::ffff:10.0.0.8',
    version: 4,
    isPrivate: true,
    anonymized: '10.0.0.0',
  },
  {
    value: '::FFFF:127.0.0.1',
    version: 4,
    isPrivate: true,
    anonymized: '127.0.0.0',
  },
  {
    value: '::ffff:7f00:1',
    version: 4,
    isPrivate: true,
    anonymized: '127.0.0.0',
  },
  {
    value: '2001:db8:85a3::8a2e:370:7334',
    version: 6,
    isPrivate: false,
    anonymized: '2001:db8:85a3::',
  },
  {
    value: '2001:DB8:85A3::1',
    version: 6,
    isPrivate: false,
    anonymized: '2001:db8:85a3::',
  },
  {
    value: 'fd12:3456:789a::1',
    version: 6,
    isPrivate: true,
    anonymized: 'fd12:3456:789a::',
  },
  { value: 'fc00::1', version: 6, isPrivate: true, anonymized: 'fc00::' },
  { value: 'fe80::1', version: 6, isPrivate: true, anonymized: 'fe80::' },
  { value: 'fe80::1%eth0', version: 6, isPrivate: true, anonymized: 'fe80::' },
  { value: '::1', version: 6, isPrivate: true, anonymized: '::' },
];

function parsed(agent: AgentCase): ParsedUserAgent {
  return {
    isBot: agent.isBot,
    device: {
      type: agent.type,
      ...(agent.os !== undefined ? { os: agent.os } : {}),
      ...(agent.osVersion !== undefined ? { osVersion: agent.osVersion } : {}),
      ...(agent.browser !== undefined ? { browser: agent.browser } : {}),
      ...(agent.browserVersion !== undefined
        ? { browserVersion: agent.browserVersion }
        : {}),
    },
  };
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

describe('parseUserAgent', () => {
  it.each(AGENTS)('$label', (agent) => {
    expect(parseUserAgent(agent.ua)).toEqual(parsed(agent));
  });

  it('laisse inconnu un agent sans signature', () => {
    expect(parseUserAgent('trackeur/1.0')).toEqual({
      isBot: false,
      device: { type: 'unknown' },
    });
  });
});

describe('classifyIp', () => {
  it.each(ADDRESSES)('$value', (address) => {
    expect(classifyIp(address.value)).toEqual({
      version: address.version,
      isPrivate: address.isPrivate,
      anonymized: address.anonymized,
    });
  });

  it('refuse une adresse illisible', () => {
    expect(classifyIp('999.1.1.1')).toBeUndefined();
    expect(classifyIp('127.0.0.01')).toBeUndefined();
    expect(classifyIp('pas-une-ip')).toBeUndefined();
    expect(classifyIp('')).toBeUndefined();
  });
});

describe('enrichPlugin', () => {
  it('ajoute client par défaut et laisse geo vide', async () => {
    const { transport, events } = memory();
    const trackeur = createTrackeur({ transport });
    const chrome = AGENTS[0];
    if (chrome === undefined) {
      throw new Error('missing chrome agent');
    }

    trackeur.capture({
      kind: 'request',
      data: {
        method: 'GET',
        path: '/users',
        ip: '203.0.113.45',
        userAgent: chrome.ua,
      },
    });
    await trackeur.flush();

    const event = events[0];
    expect(event?.kind).toBe('request');
    if (event?.kind !== 'request') {
      return;
    }
    expect(event.data?.ip).toBe('203.0.113.45');
    expect(event.data?.client).toEqual({
      ipVersion: 4,
      isPrivate: false,
      isBot: false,
      device: {
        type: 'desktop',
        os: 'Windows',
        osVersion: '10.0',
        browser: 'Chrome',
        browserVersion: '122.0.0.0',
      },
    });
    expect(event.data?.client?.geo).toBeUndefined();
    expect(event.data?.client?.ipAnonymized).toBeUndefined();
  });

  it('anonymise l’IPv4, l’IPv6 et une adresse ::ffff:', async () => {
    const { transport, events } = memory();
    const trackeur = createTrackeur({
      transport,
      enrich: { anonymizeIp: true },
    });

    trackeur.capture({
      kind: 'request',
      data: { ip: '203.0.113.45', userAgent: 'curl/8.4.0' },
    });
    trackeur.capture({
      kind: 'request',
      data: { ip: '2001:db8:85a3::8a2e:370:7334' },
    });
    trackeur.capture({
      kind: 'request',
      data: { ip: '::ffff:10.0.0.8' },
    });
    await trackeur.flush();

    expect(events[0]).toMatchObject({
      data: {
        ip: '203.0.113.45',
        client: {
          ipVersion: 4,
          isPrivate: false,
          ipAnonymized: '203.0.113.0',
          isBot: true,
          device: { type: 'bot', browser: 'curl', browserVersion: '8.4.0' },
        },
      },
    });
    expect(events[1]).toMatchObject({
      data: {
        client: {
          ipVersion: 6,
          isPrivate: false,
          ipAnonymized: '2001:db8:85a3::',
          device: { type: 'unknown' },
          isBot: false,
        },
      },
    });
    expect(events[2]).toMatchObject({
      data: {
        ip: '::ffff:10.0.0.8',
        client: {
          ipVersion: 4,
          isPrivate: true,
          ipAnonymized: '10.0.0.0',
        },
      },
    });
  });

  it('n’enrichit pas quand enabled est false', async () => {
    const { transport, events } = memory();
    const trackeur = createTrackeur({
      transport,
      enrich: { enabled: false, anonymizeIp: true },
    });

    trackeur.capture({
      kind: 'request',
      data: { ip: '10.0.0.8', userAgent: 'curl/8.4.0' },
    });
    trackeur.capture({ kind: 'response', data: { statusCode: 204 } });
    await trackeur.flush();

    expect(events[0]?.data).toEqual({
      ip: '10.0.0.8',
      userAgent: 'curl/8.4.0',
    });
    expect(events[1]?.data).toEqual({ statusCode: 204 });
  });

  it('laisse une requête sans ip ni user-agent inchangée', async () => {
    const { transport, events } = memory();
    const trackeur = createTrackeur({ transport });

    trackeur.capture({ kind: 'request', data: { path: '/health' } });
    await trackeur.flush();

    expect(events[0]?.data).toEqual({ path: '/health' });
  });

  it('enrichit après les plugins qui posent le user-agent', async () => {
    const { transport, events } = memory();
    const trackeur = createTrackeur({
      transport,
      plugins: [
        {
          name: 'stamp',
          beforeSend(event) {
            if (event.kind !== 'request') {
              return event;
            }
            return {
              ...event,
              data: { ...event.data, userAgent: 'Wget/1.21.4' },
            };
          },
        },
      ],
    });

    trackeur.capture({ kind: 'request', data: { path: '/files' } });
    await trackeur.flush();

    expect(events[0]?.data).toMatchObject({
      path: '/files',
      userAgent: 'Wget/1.21.4',
      client: {
        isBot: true,
        device: { type: 'bot', browser: 'wget', browserVersion: '1.21.4' },
      },
    });
  });

  it('conserve geo et laisse les plugins after-enrich voir isPrivate', async () => {
    const { transport, events } = memory();
    let seenPrivate: boolean | undefined;
    const trackeur = createTrackeur({
      transport,
      plugins: [
        {
          name: 'preset-geo',
          beforeSend(event) {
            if (event.kind !== 'request') {
              return event;
            }
            return {
              ...event,
              data: {
                ...event.data,
                client: {
                  device: { type: 'unknown' },
                  isBot: false,
                  geo: { countryCode: 'BJ', city: 'Cotonou' },
                },
              },
            };
          },
        },
        {
          name: 'geoip',
          stage: 'after-enrich',
          beforeSend(event) {
            if (event.kind === 'request') {
              seenPrivate = event.data?.client?.isPrivate;
            }
            return event;
          },
        },
      ],
    });

    trackeur.capture({
      kind: 'request',
      data: { ip: '10.1.2.3', userAgent: 'curl/8.4.0' },
    });
    await trackeur.flush();

    expect(seenPrivate).toBe(true);
    expect(events[0]?.data).toMatchObject({
      client: {
        isPrivate: true,
        isBot: true,
        geo: { countryCode: 'BJ', city: 'Cotonou' },
      },
    });
  });
});
