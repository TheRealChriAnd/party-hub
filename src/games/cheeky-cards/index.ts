import { lazy } from 'react';
import { WalletCards } from 'lucide-react';
import type { GameModule } from '../types';
import { MIN_PLAYERS, type CcPublicState } from './rules';
import { STRINGS } from './strings';

const cheekyCards: GameModule = {
  id: 'cheeky-cards',
  text: {
    en: { title: STRINGS.en.title, description: STRINGS.en.description },
    sv: { title: STRINGS.sv.title, description: STRINGS.sv.description },
  },
  icon: WalletCards,
  minPlayers: MIN_PLAYERS,
  maxPlayers: 16,
  showJoinInfo: (state: CcPublicState) => state.phase === 'setup',
  loadHost: async (lang) => {
    const [{ createHost }, { CARDS }] = await Promise.all([
      import('./host'),
      lang === 'sv' ? import('./cards.sv') : import('./cards.en'),
    ]);
    return (ctx) => createHost(ctx, CARDS);
  },
  TVView: lazy(() => import('./TVView')),
  PhoneView: lazy(() => import('./PhoneView')),
};

export default cheekyCards;
