import { lazy } from 'react';
import { MessagesSquare } from 'lucide-react';
import type { GameModule } from '../types';
import type { WrPublicState } from './rules';
import { STRINGS } from './strings';

const wordRush: GameModule = {
  id: 'word-rush',
  text: {
    en: { title: STRINGS.en.title, description: STRINGS.en.description },
    sv: { title: STRINGS.sv.title, description: STRINGS.sv.description },
  },
  icon: MessagesSquare,
  minPlayers: 2,
  maxPlayers: 16,
  showJoinInfo: (state: WrPublicState) => state.phase === 'setup',
  loadHost: async (lang) => {
    const [{ createHost }, { WORDS }] = await Promise.all([
      import('./host'),
      lang === 'sv' ? import('./words.sv') : import('./words.en'),
    ]);
    return (ctx) => createHost(ctx, WORDS);
  },
  TVView: lazy(() => import('./TVView')),
  PhoneView: lazy(() => import('./PhoneView')),
};

export default wordRush;
