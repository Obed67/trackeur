import { trackeurProxy } from '@trackeur/next';
import { trackeur } from './trackeur';

export const proxy = trackeurProxy(trackeur);
