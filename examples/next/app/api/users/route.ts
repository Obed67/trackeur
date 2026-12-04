import { identify, withTrackeur } from '@trackeur/next';
import { trackeur } from '../../../trackeur';
import { userFromHeader } from '../../../user';

export const GET = withTrackeur(
  async (request) => {
    const id = request.headers.get('x-user-id')?.trim();
    if (id !== undefined && id.length > 0) {
      identify(request, { id, email: `${id}@example.com`, role: 'member' });
    }
    return Response.json({
      users: [
        { id: 'usr_ada', name: 'Ada Lovelace' },
        { id: 'usr_grace', name: 'Grace Hopper' },
      ],
    });
  },
  trackeur,
  { getUser: userFromHeader },
);
