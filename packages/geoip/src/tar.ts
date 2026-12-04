import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

const BLOCK = 512;

export function extractMmdb(gzip: Buffer, directory: string): string[] {
  const tar = gunzipSync(gzip);
  mkdirSync(directory, { recursive: true });
  const written: string[] = [];
  let offset = 0;

  while (offset + BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + BLOCK);
    if (isZero(header)) {
      break;
    }
    offset += BLOCK;
    const name = entryName(header);
    const size = parseOctal(header.subarray(124, 136));
    const type = header[156];
    const data = tar.subarray(offset, offset + size);
    offset += Math.ceil(size / BLOCK) * BLOCK;
    if (!isRegularFile(type) || !name.endsWith('.mmdb')) {
      continue;
    }
    const target = path.join(directory, path.posix.basename(name));
    writeFileSync(target, data);
    written.push(target);
  }

  if (written.length === 0) {
    throw new Error('Aucune base .mmdb dans l’archive GeoLite2.');
  }
  return written;
}

function entryName(header: Buffer): string {
  const name = readString(header, 0, 100);
  const prefix = readString(header, 345, 155);
  return prefix.length === 0 ? name : `${prefix}/${name}`;
}

function readString(buffer: Buffer, start: number, length: number): string {
  const slice = buffer.subarray(start, start + length);
  const end = slice.indexOf(0);
  return slice.subarray(0, end === -1 ? slice.length : end).toString('utf8');
}

function parseOctal(slice: Buffer): number {
  const text = slice.toString('utf8').replaceAll('\0', '').trim();
  if (text.length === 0) {
    return 0;
  }
  const size = Number.parseInt(text, 8);
  if (!Number.isFinite(size) || size < 0) {
    throw new Error('Archive GeoLite2 illisible.');
  }
  return size;
}

function isRegularFile(type: number | undefined): boolean {
  return type === undefined || type === 0 || type === 48;
}

function isZero(buffer: Buffer): boolean {
  for (const byte of buffer) {
    if (byte !== 0) {
      return false;
    }
  }
  return true;
}
