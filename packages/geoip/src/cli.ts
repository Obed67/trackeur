import { downloadGeoLite2 } from './download.js';

const directory = readDirectory(process.argv.slice(2));
const licenseKey = process.env.MAXMIND_LICENSE_KEY ?? '';

if (directory !== undefined) {
  downloadGeoLite2({ licenseKey, directory }).then(
    (files) => {
      for (const file of files) {
        console.log(file);
      }
    },
    (error: unknown) => {
      console.error(
        error instanceof Error ? error.message : 'Téléchargement impossible.',
      );
      process.exitCode = 1;
    },
  );
}

function readDirectory(argv: readonly string[]): string | undefined {
  const flag = argv.indexOf('--dir');
  const value = flag === -1 ? argv[0] : argv[flag + 1];
  if (value !== undefined && !value.startsWith('--')) {
    return value;
  }
  console.error('Usage : trackeur-geoip-download --dir <dossier>');
  process.exitCode = 1;
  return undefined;
}
