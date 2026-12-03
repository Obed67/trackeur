export interface IpClassification {
  readonly version: 4 | 6;
  readonly isPrivate: boolean;
  readonly anonymized: string;
}

type Octets = readonly [number, number, number, number];

export function classifyIp(value: string): IpClassification | undefined {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  const dotted = parseV4(trimmed);
  if (dotted !== undefined) {
    return classificationV4(dotted);
  }

  const groups = expandV6(unwrap(trimmed));
  if (groups === undefined) {
    return undefined;
  }

  const mapped = mappedV4(groups);
  if (mapped !== undefined) {
    return classificationV4(mapped);
  }

  return {
    version: 6,
    isPrivate: isPrivateV6(groups),
    anonymized: anonymizedV6(groups),
  };
}

function classificationV4(octets: Octets): IpClassification {
  return {
    version: 4,
    isPrivate: isPrivateV4(octets),
    anonymized: `${octets[0]}.${octets[1]}.${octets[2]}.0`,
  };
}

function parseV4(value: string): Octets | undefined {
  const parts = value.split('.');
  if (parts.length !== 4) {
    return undefined;
  }

  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return undefined;
    }
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet > 255 || String(octet) !== part) {
      return undefined;
    }
    octets.push(octet);
  }

  const a = octets[0];
  const b = octets[1];
  const c = octets[2];
  const d = octets[3];
  if (
    a === undefined ||
    b === undefined ||
    c === undefined ||
    d === undefined
  ) {
    return undefined;
  }
  return [a, b, c, d];
}

function isPrivateV4(octets: Octets): boolean {
  const a = octets[0];
  const b = octets[1];
  if (a === 10 || a === 127) {
    return true;
  }
  if (a === 169 && b === 254) {
    return true;
  }
  if (a === 172 && b >= 16 && b <= 31) {
    return true;
  }
  if (a === 192 && b === 168) {
    return true;
  }
  return a === 100 && b >= 64 && b <= 127;
}

function unwrap(value: string): string {
  const bare =
    value.startsWith('[') && value.endsWith(']') ? value.slice(1, -1) : value;
  const zone = bare.split('%')[0];
  return zone ?? bare;
}

function expandV6(value: string): number[] | undefined {
  const mixed = /^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(value);
  let body = value;
  if (mixed !== null) {
    const tail = mixed[2];
    const prefix = mixed[1];
    if (tail === undefined || prefix === undefined) {
      return undefined;
    }
    const octets = parseV4(tail);
    if (octets === undefined) {
      return undefined;
    }
    const high = (octets[0] << 8) | octets[1];
    const low = (octets[2] << 8) | octets[3];
    body = `${prefix}${high.toString(16)}:${low.toString(16)}`;
  }

  const halves = body.split('::');
  if (halves.length > 2) {
    return undefined;
  }

  const left = hextets(halves[0]);
  const compressed = halves.length === 2;
  const right = compressed ? hextets(halves[1]) : [];
  if (left === undefined || right === undefined) {
    return undefined;
  }

  if (!compressed) {
    return left.length === 8 ? left : undefined;
  }

  const missing = 8 - left.length - right.length;
  if (missing < 1) {
    return undefined;
  }

  return [...left, ...Array.from({ length: missing }, () => 0), ...right];
}

function hextets(value: string | undefined): number[] | undefined {
  if (value === undefined || value.length === 0) {
    return [];
  }

  const parts = value.split(':');
  const numbers: number[] = [];
  for (const part of parts) {
    if (!/^[0-9a-f]{1,4}$/i.test(part)) {
      return undefined;
    }
    numbers.push(Number.parseInt(part, 16));
  }
  return numbers;
}

function mappedV4(groups: readonly number[]): Octets | undefined {
  for (let index = 0; index < 5; index += 1) {
    if (groups[index] !== 0) {
      return undefined;
    }
  }
  if (groups[5] !== 0xffff) {
    return undefined;
  }

  const high = groups[6];
  const low = groups[7];
  if (high === undefined || low === undefined) {
    return undefined;
  }

  return [(high >> 8) & 0xff, high & 0xff, (low >> 8) & 0xff, low & 0xff];
}

function isPrivateV6(groups: readonly number[]): boolean {
  const loopback =
    groups[7] === 1 && groups.slice(0, 7).every((part) => part === 0);
  if (loopback) {
    return true;
  }

  const first = groups[0];
  if (first === undefined) {
    return false;
  }
  if ((first & 0xffc0) === 0xfe80) {
    return true;
  }
  return (first & 0xfe00) === 0xfc00;
}

function anonymizedV6(groups: readonly number[]): string {
  let count = 3;
  while (count > 0 && groups[count - 1] === 0) {
    count -= 1;
  }
  if (count === 0) {
    return '::';
  }

  const head: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const part = groups[index];
    if (part === undefined) {
      return '::';
    }
    head.push(part.toString(16));
  }
  return `${head.join(':')}::`;
}
