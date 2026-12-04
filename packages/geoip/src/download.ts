import { extractMmdb } from './tar.js';

const EDITIONS = ['GeoLite2-City', 'GeoLite2-ASN'] as const;

export interface DownloadGeoLite2Options {
  readonly licenseKey: string;
  readonly directory: string;
  readonly fetchImpl?: typeof fetch;
}

export async function downloadGeoLite2(
  options: DownloadGeoLite2Options,
): Promise<readonly string[]> {
  const licenseKey = options.licenseKey.trim();
  if (licenseKey.length === 0) {
    throw new Error(
      'MAXMIND_LICENSE_KEY est absente. Créez une clé sur le compte MaxMind.',
    );
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const written: string[] = [];
  for (const edition of EDITIONS) {
    const url = new URL('https://download.maxmind.com/app/geoip_download');
    url.searchParams.set('edition_id', edition);
    url.searchParams.set('license_key', licenseKey);
    url.searchParams.set('suffix', 'tar.gz');
    const response = await fetchImpl(url);
    if (!response.ok) {
      throw new Error(
        `Téléchargement ${edition} refusé (${String(response.status)}).`,
      );
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    written.push(...extractMmdb(bytes, options.directory));
  }
  return written;
}
