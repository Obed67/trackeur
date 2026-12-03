import { withTrackeur } from '@trackeur/next';
import { trackeur } from '../../../trackeur';

export const GET = withTrackeur(async () => {
  return Response.json({
    users: [
      { id: 'usr_ada', name: 'Ada Lovelace' },
      { id: 'usr_grace', name: 'Grace Hopper' },
    ],
  });
}, trackeur);
