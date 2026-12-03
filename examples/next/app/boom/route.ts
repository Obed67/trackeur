import { withTrackeur } from '@trackeur/next';
import { trackeur } from '../../trackeur';

export const GET = withTrackeur(() => {
  throw new Error('boom');
}, trackeur);
