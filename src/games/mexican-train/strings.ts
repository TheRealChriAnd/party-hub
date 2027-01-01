import type { Dictionary } from '../../core/i18n';
const en = {
  title: 'Mexican Train', description: 'Build domino trains, play your hand, and finish with the lowest score.',
  rules: 'Match a domino to the open end of your train or the Mexican Train. Draw when stuck; doubles must be covered.',
  start: 'Start game', waiting: 'Waiting for the host to start…', round: (n: number) => `Round ${n} · double-${n}`,
  yourTurn: 'Your turn', waitingTurn: (name: string) => `Waiting for ${name}`,
  mexicanTrain: 'Mexican Train', yourTrain: 'Personal train', openTrain: 'Open', closedTrain: 'Private',
  draw: 'Draw domino', pass: 'Pass turn', pickTrain: 'Choose a train for this domino', play: 'Play selected domino',
  drew: 'You drew a domino. Play it or pass.', boneyard: (n: number) => `${n} in boneyard`,
  mustCover: 'A double is open! Cover it before playing elsewhere.', played: 'played',
  roundOver: 'Round over', scores: 'Scores', nextRound: 'Next round', final: 'Game over', winner: (name: string) => `${name} wins with the lowest score!`,
  hand: (n: number) => `Your hand · ${n} dominoes`, startHint: 'The host starts when everyone is ready.',
};
const sv: typeof en = {
  title: 'Mexican Train', description: 'Bygg dominotåg, spela ut handen och få lägst poäng.',
  rules: 'Matcha en domino mot ditt tåg eller det mexikanska tåget. Dra när du fastnar; dubblar måste täckas.',
  start: 'Starta spelet', waiting: 'Väntar på att värden startar…', round: (n) => `Runda ${n} · dubbel-${n}`,
  yourTurn: 'Din tur', waitingTurn: (name) => `Väntar på ${name}`,
  mexicanTrain: 'Mexikanska tåget', yourTrain: 'Eget tåg', openTrain: 'Öppet', closedTrain: 'Privat',
  draw: 'Dra en domino', pass: 'Passa turen', pickTrain: 'Välj tåg för dominon', play: 'Spela vald domino',
  drew: 'Du drog en domino. Spela den eller passa.', boneyard: (n) => `${n} i högen`,
  mustCover: 'En dubbel är öppen! Täck den innan du spelar någon annanstans.', played: 'spelar',
  roundOver: 'Rundan är slut', scores: 'Poäng', nextRound: 'Nästa runda', final: 'Spelet är slut', winner: (name) => `${name} vinner med lägst poäng!`,
  hand: (n) => `Din hand · ${n} dominobrickor`, startHint: 'Värden startar när alla är redo.',
};
export const STRINGS: Dictionary<typeof en> = { en, sv };