import { lazy } from 'react';
import { Layers3 } from 'lucide-react';
import type { GameModule } from '../types';
import { STRINGS } from './strings';

const stackSprint: GameModule = {
  id: 'stack-sprint',
  text: { en: { title: STRINGS.en.title, description: STRINGS.en.description }, sv: { title: STRINGS.sv.title, description: STRINGS.sv.description } },
  icon: Layers3,
  minPlayers: 2,
  maxPlayers: 6,
  showJoinInfo: (state: { phase: string }) => state.phase === 'setup',
  loadHost: async () => { const { createHost } = await import('./host'); return createHost; },
  TVView: lazy(() => import('./TVView')),
  PhoneView: lazy(() => import('./PhoneView')),
};
export default stackSprint;