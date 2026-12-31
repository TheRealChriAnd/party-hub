import { lazy } from 'react';
import { VenetianMask } from 'lucide-react';
import type { GameModule } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS, type SaPublicState } from './rules';
import { STRINGS } from './strings';

const secretAlliance: GameModule = {
  id: 'secret-alliance',
  text: {
    en: { title: STRINGS.en.title, description: STRINGS.en.description },
    sv: { title: STRINGS.sv.title, description: STRINGS.sv.description },
  },
  icon: VenetianMask,
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  showJoinInfo: (state: SaPublicState) => state.phase === 'setup',
  loadHost: async () => {
    const { createHost } = await import('./host');
    return createHost;
  },
  TVView: lazy(() => import('./TVView')),
  PhoneView: lazy(() => import('./PhoneView')),
};

export default secretAlliance;
