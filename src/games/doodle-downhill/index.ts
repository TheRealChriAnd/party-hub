import { lazy } from 'react';
import { Mountain } from 'lucide-react';
import type { GameModule } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS, type DdPublicState } from './rules';
import { STRINGS } from './strings';

const doodleDownhill: GameModule = {
  id: 'doodle-downhill',
  text: {
    en: { title: STRINGS.en.title, description: STRINGS.en.description },
    sv: { title: STRINGS.sv.title, description: STRINGS.sv.description },
  },
  icon: Mountain,
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  showJoinInfo: (state: DdPublicState) => state.phase === 'setup',
  loadHost: async () => {
    const { createHost } = await import('./host');
    return (ctx) => createHost(ctx);
  },
  TVView: lazy(() => import('./TVView')),
  PhoneView: lazy(() => import('./PhoneView')),
};

export default doodleDownhill;
