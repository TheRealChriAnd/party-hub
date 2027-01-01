import type { Dictionary } from '../../core/i18n';

const en = {
  title: 'Stack Sprint', description: 'Race to empty your stock pile by building four shared stacks in ascending order.',
  rules: 'Play cards from your hand, stock pile, or discard piles onto the four shared stacks in ascending order. End your turn by discarding one card.',
  start: 'Start game', waiting: 'Waiting for the host to start…', yourTurn: 'Your turn', waitingTurn: (name: string) => `Waiting for ${name}`,
  build: 'Build stacks', stock: 'Stock', hand: 'Your hand', discards: 'Your discard piles', draw: 'Draw cards', endTurn: 'Discard and end turn',
  chooseDiscard: 'Choose a card to discard', invalid: 'That card cannot go there.', stockWon: (name: string) => `${name} emptied their stock pile and wins!`,
  privateHand: 'cards in hand · private',
  playFromHand: 'Play', playStock: 'Play stock card', selectPile: 'Choose a build stack',
};
const sv: typeof en = {
  title: 'Stack Sprint', description: 'Tävla om att tömma din lagerhög genom att bygga fyra gemensamma högar i stigande ordning.',
  rules: 'Spela kort från handen, lagerhögen eller kasthögarna på de fyra gemensamma högarna i stigande ordning. Avsluta turen genom att kasta ett kort.',
  start: 'Starta spelet', waiting: 'Väntar på att värden startar…', yourTurn: 'Din tur', waitingTurn: (name) => `Väntar på ${name}`,
  build: 'Bygghögar', stock: 'Lager', hand: 'Din hand', discards: 'Dina kasthögar', draw: 'Dra kort', endTurn: 'Kasta och avsluta turen',
  chooseDiscard: 'Välj ett kort att kasta', invalid: 'Det kortet kan inte läggas där.', stockWon: (name) => `${name} tömde sin lagerhög och vinner!`,
  privateHand: 'kort på handen · privat',
  playFromHand: 'Spela', playStock: 'Spela lagerkort', selectPile: 'Välj en bygghög',
};
export const STRINGS: Dictionary<typeof en> = { en, sv };