import type { Lang } from '../../core/i18n';

/**
 * Optional Everlands rules on top of the base game. Each feature is added in its own commit
 * and can be switched on/off by the VIP before the game starts, so unbalanced ones are easy
 * to disable (toggle) or remove (revert the commit).
 *
 * The host reads `settings.features[id]`; nothing here should change the base rules when off.
 */
export interface Feature {
  id: string;
  defaultOn: boolean;
  text: Record<Lang, { name: string; description: string }>;
}

export const FEATURES: Feature[] = [
  {
    id: 'autoPlace',
    defaultOn: false,
    text: {
      en: {
        name: 'Auto-placed start',
        description: 'The starting villages are placed for everyone in a fair draft, so the game starts right away.',
      },
      sv: {
        name: 'Automatisk start',
        description: 'Startbyarna placeras åt alla i en rättvis turordning, så spelet kommer igång direkt.',
      },
    },
  },
  {
    id: 'fog',
    defaultOn: false,
    text: {
      en: {
        name: 'Fog of war',
        description: "The whole map starts hidden. The game places everyone's start villages fairly (it knows the map), building reveals the tiles around it and each new resource tile gives 1 card. No island bonus.",
      },
      sv: {
        name: 'Dimma',
        description: 'Hela kartan är dold från start. Spelet placerar allas startbyar rättvist (det känner till kartan), bygg för att avslöja rutorna runt omkring – varje ny resursruta ger 1 kort. Ingen ö-bonus.',
      },
    },
  },
  {
    id: 'fish',
    defaultOn: false,
    text: {
      en: {
        name: 'Fishing',
        description: 'On a roll of 2, 3, 11 or 12 every sea tile next to your village gives 1 fish (city: 2). Trade fish 2:1 with the bank for any resource, or with other players. The pirate blocks its sea tile.',
      },
      sv: {
        name: 'Fiske',
        description: 'Vid slag 2, 3, 11 eller 12 ger varje havsruta intill din by 1 fisk (stad: 2). Byt fisk 2:1 med banken mot valfri resurs, eller med andra spelare. Piraten blockerar sin havsruta.',
      },
    },
  },
  {
    id: 'randomWorld',
    defaultOn: false,
    text: {
      en: {
        name: 'Random world',
        description: 'A completely random map: the same tiles scattered as islands of 2 or more tiles. You may start anywhere and there is no island bonus.',
      },
      sv: {
        name: 'Slumpad värld',
        description: 'En helt slumpad karta: samma rutor utspridda som öar med minst 2 rutor. Du får starta var som helst och det finns ingen ö-bonus.',
      },
    },
  },
  {
    id: 'metropolis',
    defaultOn: false,
    text: {
      en: {
        name: 'Metropolis',
        description: 'Upgrade a city to a metropolis for 1 timber, 1 clay, 2 grain and 3 ore. A metropolis collects 3 cards per roll and is worth 3 points. Max 3 per player.',
      },
      sv: {
        name: 'Metropol',
        description: 'Uppgradera en stad till en metropol för 1 trä, 1 lera, 2 säd och 3 malm. En metropol ger 3 kort per slag och är värd 3 poäng. Max 3 per spelare.',
      },
    },
  },
  {
    id: 'scouting',
    defaultOn: false,
    text: {
      en: {
        name: 'Scouting',
        description: 'Each road or ship you build has a 50% chance to find 1 card from one of the two tiles beside it (sea gives fish with Fishing, gold any resource). The bandit and pirate block their tile.',
      },
      sv: {
        name: 'Spaning',
        description: 'Varje väg eller skepp du bygger har 50 % chans att hitta 1 kort från en av de två rutorna bredvid (hav ger fisk med Fiske, guld valfri resurs). Rövaren och piraten blockerar sin ruta.',
      },
    },
  },
];

export function defaultFeatures(): Record<string, boolean> {
  return Object.fromEntries(FEATURES.map((f) => [f.id, f.defaultOn]));
}
