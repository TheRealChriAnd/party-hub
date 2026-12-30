import type { CompanyId } from './rules';

export interface NewsCard {
  id: string;
  /** Price changes; `all` hits every company. */
  prices?: Partial<Record<CompanyId | 'all', number>>;
  /** Money to the player who rolled (negative: they pay). */
  roller?: number;
  /** Money to every player. */
  everyone?: number;
}

/** Headlines live in strings.ts under the same id. */
export const NEWS: readonly NewsCard[] = [
  { id: 'crash', prices: { all: -30 } },
  { id: 'boom', prices: { all: 20 } },
  { id: 'rateCut', prices: { all: 10 } },
  { id: 'rateHike', prices: { all: -15 } },
  { id: 'heatwave', prices: { energy: 30, food: -10 } },
  { id: 'oreFind', prices: { mining: 40 } },
  { id: 'mineFlood', prices: { mining: -35 } },
  { id: 'forestFire', prices: { forest: -40 } },
  { id: 'buildingBoom', prices: { forest: 30, mining: 15 } },
  { id: 'hitGadget', prices: { tech: 40 } },
  { id: 'dataLeak', prices: { tech: -40 } },
  { id: 'canalBlocked', prices: { shipping: -35, food: -10 } },
  { id: 'exportRecord', prices: { shipping: 30 } },
  { id: 'bunDay', prices: { food: 35 } },
  { id: 'sugarTax', prices: { food: -25 } },
  { id: 'fuelPrices', prices: { shipping: -20, energy: 20 } },
  { id: 'greenSubsidy', prices: { energy: 35, forest: 10 } },
  { id: 'blackout', prices: { energy: -30, tech: -15 } },
  { id: 'robotMerger', prices: { tech: 25, mining: 10 } },
  { id: 'storm', prices: { shipping: -25, forest: -15 } },
  { id: 'royalWedding', prices: { food: 20, shipping: 10 } },
  { id: 'taxRefund', roller: 1_000 },
  { id: 'auditFine', roller: -1_000 },
  { id: 'lottery', everyone: 500 },
];