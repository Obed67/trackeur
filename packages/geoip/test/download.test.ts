import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { downloadGeoLite2 } from '../src/download.js';

describe('downloadGeoLite2', () => {
  it('refuse une clé absente sans appeler le réseau', async () => {
    let called = false;
    const fetchImpl: typeof fetch = () => {
      called = true;
      return Promise.resolve(new Response(null, { status: 500 }));
    };

    await expect(
      downloadGeoLite2({
        licenseKey: '  ',
        directory: tmpdir(),
        fetchImpl,
      }),
    ).rejects.toThrow(/MAXMIND_LICENSE_KEY/);
    expect(called).toBe(false);
  });

  it('extrait les bases sans écrire la clé dans l’erreur', async () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'trackeur-geoip-'));
    const archives = new Map([
      [
        'GeoLite2-City',
        archive('GeoLite2-City_20240101/GeoLite2-City.mmdb', 'city'),
      ],
      [
        'GeoLite2-ASN',
        archive('GeoLite2-ASN_20240101/GeoLite2-ASN.mmdb', 'asn'),
      ],
    ]);

    const fetchImpl: typeof fetch = (input) => {
      const url = new URL(String(input));
      expect(url.searchParams.get('license_key')).toBe('secret-key');
      expect(url.searchParams.get('suffix')).toBe('tar.gz');
      const edition = url.searchParams.get('edition_id') ?? '';
      const body = archives.get(edition);
      if (body === undefined) {
        return Promise.resolve(new Response(null, { status: 404 }));
      }
      return Promise.resolve(new Response(body, { status: 200 }));
    };

    const files = await downloadGeoLite2({
      licenseKey: 'secret-key',
      directory,
      fetchImpl,
    });

    expect(files.map((file) => path.basename(file))).toEqual([
      'GeoLite2-City.mmdb',
      'GeoLite2-ASN.mmdb',
    ]);
    expect(
      readFileSync(path.join(directory, 'GeoLite2-City.mmdb'), 'utf8'),
    ).toBe('city');
    expect(
      readFileSync(path.join(directory, 'GeoLite2-ASN.mmdb'), 'utf8'),
    ).toBe('asn');
  });

  it('signale un refus sans révéler la clé', async () => {
    const fetchImpl: typeof fetch = () =>
      Promise.resolve(new Response(null, { status: 401 }));

    await expect(
      downloadGeoLite2({
        licenseKey: 'secret-key',
        directory: tmpdir(),
        fetchImpl,
      }),
    ).rejects.toThrow(/GeoLite2-City/);
  });
});

function archive(name: string, body: string): Buffer {
  const content = Buffer.from(body);
  const header = Buffer.alloc(512);
  header.write(name, 0, 'utf8');
  header.write(content.length.toString(8).padStart(11, '0'), 124, 'utf8');
  header[156] = 48;
  const padding = Buffer.alloc(
    Math.ceil(content.length / 512) * 512 - content.length,
  );
  return gzipSync(
    Buffer.concat([header, content, padding, Buffer.alloc(1024)]),
  );
}
