import { lazy } from 'react';
import { Hexagon } from 'lucide-react';
import type { GameModule } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS, type ElPublicState } from './rules';
import { STRINGS } from './strings';

const everlands: GameModule = {
  id: 'everlands',
  text: {
    en: { title: STRINGS.en.title, description: STRINGS.en.description },
    sv: { title: STRINGS.sv.title, description: STRINGS.sv.description },
  },
  icon: Hexagon,
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  showJoinInfo: (state: ElPublicState) => state.phase === 'setup',
  loadHost: async () => {
    const { createHost } = await import('./host');
    return createHost;
  },
  TVView: lazy(() => import('./TVView')),
  PhoneView: lazy(() => import('./PhoneView')),
};

export default everlands;
