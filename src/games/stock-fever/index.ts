import { lazy } from 'react';
import { TrendingUp } from 'lucide-react';
import type { GameModule } from '../types';
import { MAX_PLAYERS, MIN_PLAYERS, type WsPublicState } from './rules';
import { STRINGS } from './strings';

const stockFever: GameModule = {
  id: 'stock-fever',
  text: {
    en: { title: STRINGS.en.title, description: STRINGS.en.description },
    sv: { title: STRINGS.sv.title, description: STRINGS.sv.description },
  },
  icon: TrendingUp,
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  showJoinInfo: (state: WsPublicState) => state.phase === 'setup' || state.phase === 'claim',
  loadHost: async () => {
    const { createHost } = await import('./host');
    return (ctx) => createHost(ctx);
  },
  TVView: lazy(() => import('./TVView')),
  PhoneView: lazy(() => import('./PhoneView')),
};

export default stockFever;