import { trackeurOnRequestError } from '@trackeur/next';
import { trackeur } from './trackeur';

export const onRequestError = trackeurOnRequestError(trackeur);
