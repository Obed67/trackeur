import { trackeurProxy } from '@trackeur/next';
import { trackeur } from './trackeur';
import { userFromHeader } from './user';

export const proxy = trackeurProxy(trackeur, { getUser: userFromHeader });
