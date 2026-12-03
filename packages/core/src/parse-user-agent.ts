import type { ClientDevice, DeviceType } from './types/event.js';

export interface ParsedUserAgent {
  readonly device: ClientDevice;
  readonly isBot: boolean;
}

interface BotRule {
  readonly name: string;
  readonly pattern: RegExp;
  readonly version: RegExp;
}

const BOTS: readonly BotRule[] = [
  {
    name: 'Googlebot',
    pattern:
      /googlebot|adsbot-google|mediapartners-google|google-inspectiontool|storebot-google/i,
    version: /googlebot\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'Bingbot',
    pattern: /bingbot/i,
    version: /bingbot\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'DuckDuckBot',
    pattern: /duckduckbot/i,
    version: /duckduckbot\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'Baiduspider',
    pattern: /baiduspider/i,
    version: /baiduspider\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'YandexBot',
    pattern: /yandexbot/i,
    version: /yandexbot\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'Applebot',
    pattern: /applebot/i,
    version: /applebot\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'AhrefsBot',
    pattern: /ahrefsbot/i,
    version: /ahrefsbot\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'SemrushBot',
    pattern: /semrushbot/i,
    version: /semrushbot\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'facebookexternalhit',
    pattern: /facebookexternalhit/i,
    version: /facebookexternalhit\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'Twitterbot',
    pattern: /twitterbot/i,
    version: /twitterbot\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'Slackbot',
    pattern: /slackbot/i,
    version: /slackbot\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'Discordbot',
    pattern: /discordbot/i,
    version: /discordbot\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'LinkedInBot',
    pattern: /linkedinbot/i,
    version: /linkedinbot\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'TelegramBot',
    pattern: /telegrambot/i,
    version: /telegrambot\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'WhatsApp',
    pattern: /whatsapp/i,
    version: /whatsapp\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'curl',
    pattern: /curl\//i,
    version: /curl\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'wget',
    pattern: /wget\//i,
    version: /wget\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'python-requests',
    pattern: /python-requests/i,
    version: /python-requests\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'Postman',
    pattern: /postmanruntime|postman/i,
    version: /postmanruntime\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'Go-http-client',
    pattern: /go-http-client/i,
    version: /go-http-client\/(\d+(?:\.\d+)*)/i,
  },
  {
    name: 'Java',
    pattern: /^java\//i,
    version: /^java\/(\d+(?:\.\d+)*)/i,
  },
];

interface Label {
  readonly name?: string;
  readonly version?: string;
}

export function parseUserAgent(value: string): ParsedUserAgent {
  const ua = value.trim();
  const bot = matchBot(ua);
  if (bot !== undefined) {
    return {
      isBot: true,
      device: {
        type: 'bot',
        browser: bot.name,
        ...(bot.version !== undefined ? { browserVersion: bot.version } : {}),
      },
    };
  }

  return { isBot: false, device: readDevice(ua) };
}

function matchBot(
  ua: string,
): { readonly name: string; readonly version?: string } | undefined {
  if (ua.length === 0) {
    return undefined;
  }

  for (const rule of BOTS) {
    if (!rule.pattern.test(ua)) {
      continue;
    }
    const version = capture(rule.version, ua);
    return {
      name: rule.name,
      ...(version !== undefined ? { version } : {}),
    };
  }

  return undefined;
}

function readDevice(ua: string): ClientDevice {
  const os = readOs(ua);
  const browser = readBrowser(ua);
  return {
    type: deviceType(ua),
    ...(os.name !== undefined ? { os: os.name } : {}),
    ...(os.version !== undefined ? { osVersion: os.version } : {}),
    ...(browser.name !== undefined ? { browser: browser.name } : {}),
    ...(browser.version !== undefined
      ? { browserVersion: browser.version }
      : {}),
  };
}

function deviceType(ua: string): DeviceType {
  if (ua.length === 0) {
    return 'unknown';
  }
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) {
    return 'tablet';
  }
  if (/Android/i.test(ua) && !/Mobile/i.test(ua)) {
    return 'tablet';
  }
  if (/iPhone|iPod|Android|Mobile|Windows Phone|IEMobile/i.test(ua)) {
    return 'mobile';
  }
  if (/Windows|Macintosh|Mac OS X|Linux|CrOS|X11/i.test(ua)) {
    return 'desktop';
  }
  return 'unknown';
}

function readOs(ua: string): Label {
  if (/iPhone|iPad|iPod/i.test(ua)) {
    const version = capture(/(?:iPhone|iPad|iPod).*?OS (\d+(?:[_.]\d+)*)/i, ua);
    return {
      name: 'iOS',
      ...(version !== undefined ? { version: version.replace(/_/g, '.') } : {}),
    };
  }

  if (/Android/i.test(ua)) {
    const version = capture(/Android (\d+(?:\.\d+)*)/i, ua);
    return {
      name: 'Android',
      ...(version !== undefined ? { version } : {}),
    };
  }

  if (/Windows/i.test(ua)) {
    const version = capture(/Windows NT (\d+\.\d+)/i, ua);
    return {
      name: 'Windows',
      ...(version !== undefined ? { version } : {}),
    };
  }

  if (/Macintosh|Mac OS X/i.test(ua)) {
    const version = capture(/Mac OS X (\d+(?:[_.]\d+)*)/i, ua);
    return {
      name: 'macOS',
      ...(version !== undefined ? { version: version.replace(/_/g, '.') } : {}),
    };
  }

  if (/Linux/i.test(ua)) {
    return { name: 'Linux' };
  }

  return {};
}

function readBrowser(ua: string): Label {
  const samsung = capture(/SamsungBrowser\/(\d+(?:\.\d+)*)/i, ua);
  if (samsung !== undefined) {
    return { name: 'Samsung Internet', version: samsung };
  }

  const edge = capture(/Edg(?:e|iOS|A)?\/(\d+(?:\.\d+)*)/i, ua);
  if (edge !== undefined) {
    return { name: 'Edge', version: edge };
  }

  const opera = capture(/(?:OPR|Opera Mini|Opera)\/(\d+(?:\.\d+)*)/i, ua);
  if (opera !== undefined) {
    return { name: 'Opera', version: opera };
  }

  const firefox = capture(/(?:Firefox|FxiOS)\/(\d+(?:\.\d+)*)/i, ua);
  if (firefox !== undefined) {
    return { name: 'Firefox', version: firefox };
  }

  const chrome = capture(/(?:Chrome|CriOS)\/(\d+(?:\.\d+)*)/i, ua);
  if (chrome !== undefined) {
    return { name: 'Chrome', version: chrome };
  }

  if (/Safari\//i.test(ua)) {
    const version = capture(/Version\/(\d+(?:\.\d+)*)/i, ua);
    return {
      name: 'Safari',
      ...(version !== undefined ? { version } : {}),
    };
  }

  return {};
}

function capture(pattern: RegExp, value: string): string | undefined {
  const found = pattern.exec(value)?.[1];
  if (found === undefined || found.length === 0) {
    return undefined;
  }
  return found;
}
