import { lazy } from 'react';
import { Car } from 'lucide-react';
import type { GameModule } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS, type WrPublicState } from './rules';
import { STRINGS } from './strings';

const wreckRally: GameModule = {
  id: 'wreck-rally',
  text: {
    en: { title: STRINGS.en.title, description: STRINGS.en.description },
    sv: { title: STRINGS.sv.title, description: STRINGS.sv.description },
  },
  icon: Car,
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  showJoinInfo: (state: WrPublicState) => state.phase === 'setup',
  loadHost: async () => {
    const { createHost } = await import('./host');
    return (ctx) => createHost(ctx);
  },
  TVView: lazy(() => import('./TVView')),
  PhoneView: lazy(() => import('./PhoneView')),
};

export default wreckRally;
