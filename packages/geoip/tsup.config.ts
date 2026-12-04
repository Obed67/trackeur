import { defineConfig } from 'tsup';

const shared = {
  format: ['esm', 'cjs'] as ('esm' | 'cjs')[],
  sourcemap: true,
  splitting: false,
  target: 'es2022' as const,
  outDir: 'dist',
  external: ['@trackeur/core', 'maxmind'],
};

export default defineConfig([
  {
    ...shared,
    entry: ['src/index.ts'],
    dts: {
      compilerOptions: {
        ignoreDeprecations: '6.0',
      },
    },
    clean: true,
  },
  {
    ...shared,
    entry: { cli: 'src/cli.ts' },
    format: ['esm'],
    banner: { js: '#!/usr/bin/env node' },
    clean: false,
  },
]);
