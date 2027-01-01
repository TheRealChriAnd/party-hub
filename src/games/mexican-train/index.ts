import { lazy } from 'react';
import { TrainFront } from 'lucide-react';
import type { GameModule } from '../types';
import { STRINGS } from './strings';

const mexicanTrain: GameModule = {
  id: 'mexican-train',
  text: { en: { title: STRINGS.en.title, description: STRINGS.en.description }, sv: { title: STRINGS.sv.title, description: STRINGS.sv.description } },
  icon: TrainFront,
  minPlayers: 2,
  maxPlayers: 7,
  showJoinInfo: (state: { phase: string }) => state.phase === 'setup',
  loadHost: async () => { const { createHost } = await import('./host'); return createHost; },
  TVView: lazy(() => import('./TVView')),
  PhoneView: lazy(() => import('./PhoneView')),
};
export default mexicanTrain;