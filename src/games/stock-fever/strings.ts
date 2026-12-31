import type { Dictionary } from '../../core/i18n';
import type { CarKind, Deck, GroupId, LogEntry, Square, Step } from './rules';
import { square } from './rules';
import { BANKS, COMPANIES } from './rules';

/** The name of a board square. */
export function squareName(t: Texts, sq: number): string {
  const s = square(sq);
  return s.kind === 'company' ? COMPANIES[s.c].name : s.kind === 'bank' ? t.bank(s.b) : t.squares[s.kind];
}

type Cards = Record<string, { title: string; body: string }>;

const enCards: Cards = {
  atmError: { title: 'Machine error', body: 'The cash machine pays out too much. Keep 50 000.' },
  atmBonus: { title: 'Loyal saver', body: 'The bank pays a bonus of 10 % of your savings.' },
  atmGift: { title: 'Welcome gift', body: 'The bank celebrates its new branch. Get 20 000.' },
  atmCancel: { title: 'Lucky mistake', body: 'The bank loses one of your loan papers. One loan is cancelled.' },
  atmFee: { title: 'Service fee', body: 'Pay 10 000 in fees.' },
  atmSkim: { title: 'Card skimmed', body: 'Someone copied your card. Lose 60 000.' },
  atmSwallow: { title: 'Card swallowed', body: 'A new card and a lost day cost you 25 000.' },
  atmBuild: { title: 'Building loan approved', body: 'Go straight to Build.' },
  atmLottery: { title: 'Lottery win', body: 'Your scratch card was a winner. Get 100 000.' },
  atmAdvice: { title: 'Paid advice', body: 'Everyone pays you 10 000 for your tips.' },
  atmCard: { title: 'Annual card fee', body: 'Pay 5 000.' },
  atmRefund: { title: 'Refund', body: 'Overcharged fees come back. Get 30 000.' },
  inAudit: { title: 'Audit', body: 'Your books need a lot of work. Pay 100 000.' },
  inPropertyTax: { title: 'Property tax', body: 'Pay 20 000 per building you own.' },
  inLicense: { title: 'Licence fees', body: 'Pay 10 000 per company you own.' },
  inInsider: { title: 'Insider trading', body: 'You knew too much. Pay a fine of 150 000.' },
  inFreeze: { title: 'Frozen account', body: 'Pay 20 % of your savings.' },
  inFire: { title: 'Fire!', body: 'Your most valuable building burns down.' },
  inFundTax: { title: 'Fund tax', body: 'Pay 15 000 per fund you own.' },
  inClean: { title: 'Clean books', body: 'The inspectors find nothing. Get 25 000 for your trouble.' },
  inTaxBack: { title: 'Tax refund', body: 'Get 40 000 back.' },
  inConsult: { title: 'Expert witness', body: 'Everyone pays you 20 000.' },
  inRate: { title: 'Rate review', body: 'Roll the die for a new interest rate.' },
  inNews: { title: 'To the press', body: 'Go to the Market news square.' },
  nwHousing: { title: 'Housing shortage', body: 'Property rents are doubled until the next news.' },
  nwTechCrash: { title: 'Tech crash', body: 'Electronics rents are halved until the next news.' },
  nwPharma: { title: 'Medical breakthrough', body: 'Pharma dividends are doubled until the next news.' },
  nwGlobal: { title: 'Global worries', body: 'Foreign dividends are halved until the next news.' },
  nwBoom: { title: 'World boom', body: 'Foreign dividends are doubled until the next news.' },
  nwCredit: { title: 'Credit crunch', body: 'No new loans until the next news.' },
  nwRentFreeze: { title: 'Rent freeze', body: 'All rents are halved until the next news.' },
  nwRaise: { title: 'Central bank raises the rate', body: 'The interest rate goes up one step.' },
  nwCut: { title: 'Central bank cuts the rate', body: 'The interest rate goes down one step.' },
  nwRate: { title: 'Rate turmoil', body: 'Roll the die for a new interest rate.' },
  nwHoliday: { title: 'Bank holiday', body: 'Everyone gets 20 000.' },
  nwStrike: { title: 'Strike', body: 'Pay 5 000 per company you own.' },
  nwGrant: { title: 'Building grant', body: 'Build for free on your most expensive company without a building.' },
  nwStorm: { title: 'Storm', body: 'Your most valuable building is blown away.' },
  nwBonus: { title: 'Bonus season', body: 'Get 75 000.' },
  nwForest: { title: 'Timber boom', body: 'Forestry rents are doubled until the next news.' },
};

const svCards: Cards = {
  atmError: { title: 'Fel i automaten', body: 'Bankomaten ger ut för mycket. Behåll 50 000.' },
  atmBonus: { title: 'Trogen sparare', body: 'Banken ger en bonus på 10 % av ditt sparande.' },
  atmGift: { title: 'Välkomstgåva', body: 'Banken firar sitt nya kontor. Få 20 000.' },
  atmCancel: { title: 'Lyckat misstag', body: 'Banken tappar bort ett av dina lånebevis. Ett lån stryks.' },
  atmFee: { title: 'Avgift', body: 'Betala 10 000 i avgifter.' },
  atmSkim: { title: 'Kortet skimmat', body: 'Någon kopierade ditt kort. Förlora 60 000.' },
  atmSwallow: { title: 'Kortet slukat', body: 'Nytt kort och en förlorad dag kostar 25 000.' },
  atmBuild: { title: 'Byggkredit beviljad', body: 'Gå direkt till Bygg.' },
  atmLottery: { title: 'Lotterivinst', body: 'Skraplotten var en vinnare. Få 100 000.' },
  atmAdvice: { title: 'Betalda tips', body: 'Alla betalar dig 10 000 för dina råd.' },
  atmCard: { title: 'Årsavgift', body: 'Betala 5 000 för kortet.' },
  atmRefund: { title: 'Återbetalning', body: 'För höga avgifter kommer tillbaka. Få 30 000.' },
  inAudit: { title: 'Revision', body: 'Bokföringen behöver mycket jobb. Betala 100 000.' },
  inPropertyTax: { title: 'Fastighetsskatt', body: 'Betala 20 000 per byggnad du äger.' },
  inLicense: { title: 'Tillståndsavgifter', body: 'Betala 10 000 per företag du äger.' },
  inInsider: { title: 'Insiderbrott', body: 'Du visste för mycket. Betala 150 000 i böter.' },
  inFreeze: { title: 'Fryst konto', body: 'Betala 20 % av ditt sparande.' },
  inFire: { title: 'Brand!', body: 'Din dyraste byggnad brinner ner.' },
  inFundTax: { title: 'Fondskatt', body: 'Betala 15 000 per fond du äger.' },
  inClean: { title: 'Rent mjöl i påsen', body: 'Inspektörerna hittar inget. Få 25 000 för besväret.' },
  inTaxBack: { title: 'Skatteåterbäring', body: 'Få tillbaka 40 000.' },
  inConsult: { title: 'Expertvittne', body: 'Alla betalar dig 20 000.' },
  inRate: { title: 'Räntegranskning', body: 'Slå tärningen för en ny ränta.' },
  inNews: { title: 'Till pressen', body: 'Gå till Börsnytt.' },
  nwHousing: { title: 'Bostadsbrist', body: 'Hyrorna för Fastighet dubblas till nästa nyhet.' },
  nwTechCrash: { title: 'IT-krasch', body: 'Hyrorna för Elektronik halveras till nästa nyhet.' },
  nwPharma: { title: 'Medicinskt genombrott', body: 'Utdelningen för Läkemedel dubblas till nästa nyhet.' },
  nwGlobal: { title: 'Global oro', body: 'Utländsk utdelning halveras till nästa nyhet.' },
  nwBoom: { title: 'Högkonjunktur', body: 'Utländsk utdelning dubblas till nästa nyhet.' },
  nwCredit: { title: 'Kreditstopp', body: 'Inga nya lån till nästa nyhet.' },
  nwRentFreeze: { title: 'Hyresstopp', body: 'Alla hyror halveras till nästa nyhet.' },
  nwRaise: { title: 'Riksbanken höjer', body: 'Räntan går upp ett steg.' },
  nwCut: { title: 'Riksbanken sänker', body: 'Räntan går ner ett steg.' },
  nwRate: { title: 'Ränteoro', body: 'Slå tärningen för en ny ränta.' },
  nwHoliday: { title: 'Bankhelgdag', body: 'Alla får 20 000.' },
  nwStrike: { title: 'Strejk', body: 'Betala 5 000 per företag du äger.' },
  nwGrant: { title: 'Byggbidrag', body: 'Bygg gratis på ditt dyraste företag utan byggnad.' },
  nwStorm: { title: 'Storm', body: 'Din dyraste byggnad blåser bort.' },
  nwBonus: { title: 'Bonussäsong', body: 'Få 75 000.' },
  nwForest: { title: 'Virkesboom', body: 'Hyrorna för Skog dubblas till nästa nyhet.' },
};

/** Swedish-style thousands: 600 000. */
const num = (n: number) => Math.round(n).toLocaleString('sv-SE').replace(/[\s,]/g, '\u202f');
const money = (n: number) => `${n < 0 ? '−' : ''}${num(Math.abs(n))}`;

const en = {
  title: 'Stock Fever',
  description: 'Buy Swedish companies, collect rent and dividends, invest abroad and race to millions.',
  money,
  groups: { service: 'Services', property: 'Property', forest: 'Forestry', pharma: 'Pharma', electronics: 'Electronics', finance: 'Finance' } satisfies Record<GroupId, string>,
  bank: (b: number) => `${BANKS[b].name} Bank`,
  decks: { atm: 'Cash machine', inspection: 'Bank inspection', news: 'Market news' } satisfies Record<Deck, string>,
  cars: { scrap: 'Old banger', sport: 'Sports car' } satisfies Record<CarKind, string>,
  squares: {
    news: 'Market news', atm: 'Cash machine', build: 'Build', inspection: 'Bank inspection', dividend: 'Swedish dividend',
    auction: 'Forced auction', anyCard: 'Any card', rate: 'New rate', fund: 'Fund day', company: '', bank: '',
  } satisfies Record<Square['kind'], string>,
  cards: enCards,
  round: (n: number) => `Round ${n}`,
  rate: 'Interest',
  // Setup
  howTo: 'Everyone starts with 600 000. Roll, move clockwise and buy Swedish companies, foreign shares and funds.',
  howWin: (target: string, group: string) => `First to ${target} in cash and savings wins – or a complete group and ${group}.`,
  needPlayers: (n: number) => `At least ${n} players are needed.`,
  vipStarts: (name: string) => `${name} starts the game when everyone is in.`,
  setupTitle: 'Game settings',
  targetLabel: 'Win with',
  targetHint: 'Cash + savings − loans',
  groupTargetLabel: 'Or a complete group and',
  begin: 'Start game',
  waitingForVip: (name: string) => `Waiting for ${name} to start…`,
  // Play
  turnOf: (name: string) => `${name}’s turn`,
  yourTurn: 'Your turn!',
  roll: 'Roll',
  rollN: (n: number): string => (n === 1 ? 'Roll 1 die' : 'Roll 2 dice'),
  cash: 'Cash',
  savings: 'Savings',
  loans: 'Loans',
  assets: 'Assets',
  netWorth: 'Net worth',
  capital: 'Capital',
  insured: 'Insured',
  unowned: 'For sale',
  price: 'Price',
  rent: 'Rent',
  rentBuilt: 'With building',
  buildCost: 'Building',
  dividendX: (n: string) => `Dividend: dice × ${n}`,
  fund: 'Fund',
  funds: 'Funds',
  share: (n: number) => `Share ${n}`,
  fundsLeft: (n: number) => `${n} left`,
  shop: 'Before you roll',
  buyCar: (car: string, price: string) => `${car} · ${price}`,
  carHint: { scrap: 'Always 2 dice. Resale 10 000.', sport: 'Choose 1 or 2 dice. Resale 50 000.' } satisfies Record<CarKind, string>,
  sellCar: (resale: string) => `Sell car · ${resale}`,
  insure: (price: string) => `Insurance · ${price}`,
  insureHint: 'Protects you from the nasty cards for the whole game.',
  loan: (n: string) => `Take a loan · ${n}`,
  loanHint: (left: number) => `${left} of 3 loans left. Repay at a cash machine.`,
  noLoans: 'Credit crunch – no new loans',
  repay: (n: string) => `Repay a loan · ${n}`,
  deposit: (n: string) => `Deposit ${n}`,
  withdraw: (n: string) => `Withdraw ${n}`,
  atmHint: 'Repay loans before saving. Savings earn interest at Market news (max 1 000 000).',
  atmDone: 'Done – draw a card',
  buyCompany: (price: string) => `Buy · ${price}`,
  pass: 'No thanks',
  done: 'Done',
  buyShare: (n: number, price: string) => `Share ${n} · ${price}`,
  buyFund: (price: string) => `Buy a fund · ${price}`,
  bankHint: 'You may buy one share and one fund.',
  buildHint: 'Build on any of your companies.',
  build: (price: string) => `Build · ${price}`,
  pickDeck: 'Pick a pile',
  auctionPick: 'Forced auction: choose a company to sell',
  auctionPickHint: 'Companies in a complete group are protected.',
  bid: (n: string) => `+${n}`,
  passBid: 'Pass',
  highBid: 'Highest bid',
  noBids: 'No bids yet',
  yourBid: 'Your turn to bid',
  passesLeft: (n: number): string => (n === 1 ? '1 pass left' : `${n} passes left`),
  waitingBid: (name: string) => `${name} is bidding…`,
  mustPay: (n: string) => `You won the auction. Pay ${n} – sell things or take loans if you need to.`,
  payBid: (n: string) => `Pay ${n}`,
  admitBluff: (n: string) => `I was bluffing · fine ${n}`,
  endTurn: 'End turn',
  inDebt: (n: string) => `You owe ${n}. Sell something or take a loan.`,
  sellBuilding: (n: string) => `Sell building · ${n}`,
  sellFor: (n: string) => `Sell · ${n}`,
  sellHint: 'Sold to the bank at full value. Money from sales doesn’t count towards winning this turn.',
  yourStuff: 'Your assets',
  nothingOwned: 'Nothing yet',
  skip: (name: string) => `Skip ${name} (disconnected)`,
  // Log
  log: {
    roll: (n: string, d: number[]) => `${n} rolled ${d.join(' + ')}`,
    buy: (n: string, c: string, a: string) => `${n} bought ${c} for ${a}`,
    rent: (n: string, o: string, a: string) => `${n} paid ${a} rent to ${o}`,
    shareDiv: (n: string, b: string, s: number, a: string) => `${n}: share ${s} in ${b} paid ${a}`,
    noShareDiv: (n: string, b: string) => `${n}: no share dividend in ${b}`,
    fundDiv: (n: string, b: string, a: string) => `${n}: funds in ${b} paid ${a}`,
    buyShare: (n: string, b: string, s: number) => `${n} bought share ${s} in ${b}`,
    buyFund: (n: string, b: string) => `${n} bought a fund in ${b}`,
    build: (n: string, c: string) => `${n} built on ${c}`,
    deposit: (n: string, a: string) => `${n} saved ${a}`,
    withdraw: (n: string, a: string) => `${n} withdrew ${a}`,
    loan: (n: string, a: string) => `${n} borrowed ${a}`,
    repay: (n: string, a: string) => `${n} repaid ${a}`,
    insurance: (n: string) => `${n} bought insurance`,
    car: (n: string, c: string) => `${n} bought a ${c.toLowerCase()}`,
    sellCar: (n: string, c: string) => `${n} sold the ${c.toLowerCase()}`,
    sell: (n: string, c: string, a: string) => `${n} sold ${c} for ${a}`,
    sellBuilding: (n: string, c: string) => `${n} sold the building on ${c}`,
    sellShare: (n: string, b: string, s: number) => `${n} sold share ${s} in ${b}`,
    sellFund: (n: string, b: string) => `${n} sold a fund in ${b}`,
    swDiv: (n: string, g: string, a: string) => `${n}: ${g} paid ${a} in dividends`,
    noSwDiv: (n: string) => `${n}: no dividend this time`,
    rate: (r: number) => `New interest rate: ${r} %`,
    fundDay: (n: string, b: string, a: string) => `${n}: fund day in ${b} paid ${a}`,
    fundDayNone: (b: string) => `Fund day in ${b} – nobody has funds there`,
    interestIn: (n: string, a: string) => `${n} earned ${a} interest`,
    interestOut: (n: string, a: string) => `${n} paid ${a} interest on loans`,
    card: (n: string, title: string) => `${n} drew “${title}”`,
    insured: (n: string, title: string) => `${n} drew “${title}” – insured!`,
    auction: (n: string, c: string) => `${n} must auction ${c}`,
    auctionWin: (n: string, o: string, c: string, a: string) => `${o} bought ${c} from ${n} for ${a}`,
    auctionKeep: (n: string, c: string, a: string) => `${n} kept ${c} for ${a}`,
    auctionNone: (n: string, c: string) => `No bids – ${n} keeps ${c}`,
    bluff: (n: string, a: string) => `${n} was bluffing! Fine ${a}`,
    writeOff: (n: string, a: string) => `${n} is broke – ${a} written off`,
  },
  winnerIs: (name: string) => `${name} is the tycoon!`,
  vipPlayAgain: (name: string) => `${name} can start a new game.`,
  playAgain: 'Play again',
  youWon: 'You won!',
  place: (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'} place`,
  activeNews: 'In effect',
  status: {
    pre: 'is about to roll', buy: 'is thinking about buying', bank: 'is at the bank', build: 'is building', atm: 'is at the cash machine',
    pickDeck: 'is choosing a pile', auctionPick: 'is choosing a company to auction', auction: 'is holding an auction',
    auctionPay: 'is waiting for payment', post: 'is finishing the turn',
  } satisfies Record<Step, string>,
  landedOn: (s: string) => `On ${s}`,
  shares: 'Shares',
  youLead: 'You have the highest bid',
  leads: (n: string) => `Highest: ${n}`,
  bidAmount: (n: string) => `Bid ${n}`,
  ofTarget: (n: string) => `of ${n}`,
  taken: 'Sold',
  fundsOwned: (n: number): string => (n === 1 ? '1 fund' : `${n} funds`),
};

const sv: typeof en = {
  title: 'Aktiefeber',
  description: 'Köp svenska företag, kassera hyror och utdelning, investera utomlands och jaga miljonerna.',
  money,
  groups: { service: 'Tjänst', property: 'Fastighet', forest: 'Skog', pharma: 'Läkemedel', electronics: 'Elektronik', finance: 'Finans' },
  bank: (b) => `${BANKS[b].name} Bank`,
  decks: { atm: 'Bankomat', inspection: 'Bankinspektionen', news: 'Börsnytt' },
  cars: { scrap: 'Skrotbil', sport: 'Sportbil' },
  squares: {
    news: 'Börsnytt', atm: 'Bankomat', build: 'Bygg', inspection: 'Bankinspektionen', dividend: 'Utdelning svenska företag',
    auction: 'Exekutiv auktion', anyCard: 'Valfritt kort', rate: 'Ny ränta', fund: 'Fondutdelning', company: '', bank: '',
  },
  cards: svCards,
  round: (n) => `Runda ${n}`,
  rate: 'Ränta',
  howTo: 'Alla börjar med 600 000. Slå, gå medurs och köp svenska företag, utländska aktier och fonder.',
  howWin: (target, group) => `Först till ${target} i kontanter och sparande vinner – eller en hel koncern och ${group}.`,
  needPlayers: (n) => `Minst ${n} spelare behövs.`,
  vipStarts: (name) => `${name} startar spelet när alla är med.`,
  setupTitle: 'Inställningar',
  targetLabel: 'Vinn med',
  targetHint: 'Kontanter + sparande − lån',
  groupTargetLabel: 'Eller en hel koncern och',
  begin: 'Starta spelet',
  waitingForVip: (name) => `Väntar på att ${name} ska starta…`,
  turnOf: (name) => `${name}s tur`,
  yourTurn: 'Din tur!',
  roll: 'Slå',
  rollN: (n) => (n === 1 ? 'Slå 1 tärning' : 'Slå 2 tärningar'),
  cash: 'Kontanter',
  savings: 'Sparande',
  loans: 'Lån',
  assets: 'Tillgångar',
  netWorth: 'Förmögenhet',
  capital: 'Kapital',
  insured: 'Försäkrad',
  unowned: 'Till salu',
  price: 'Pris',
  rent: 'Hyra',
  rentBuilt: 'Bebyggd',
  buildCost: 'Bygg',
  dividendX: (n) => `Utdelning: tärningar × ${n}`,
  fund: 'Fond',
  funds: 'Fonder',
  share: (n) => `Aktie ${n}`,
  fundsLeft: (n) => `${n} kvar`,
  shop: 'Innan du slår',
  buyCar: (car, price) => `${car} · ${price}`,
  carHint: { scrap: 'Alltid 2 tärningar. Säljs för 10 000.', sport: 'Välj 1 eller 2 tärningar. Säljs för 50 000.' },
  sellCar: (resale) => `Sälj bilen · ${resale}`,
  insure: (price) => `Försäkring · ${price}`,
  insureHint: 'Skyddar mot de elaka korten hela spelet.',
  loan: (n) => `Ta ett lån · ${n}`,
  loanHint: (left) => `${left} av 3 lån kvar. Betalas tillbaka på Bankomat.`,
  noLoans: 'Kreditstopp – inga nya lån',
  repay: (n) => `Betala tillbaka ett lån · ${n}`,
  deposit: (n) => `Sätt in ${n}`,
  withdraw: (n) => `Ta ut ${n}`,
  atmHint: 'Betala lån innan du sparar. Sparandet ger ränta på Börsnytt (max 1 000 000).',
  atmDone: 'Klar – dra ett kort',
  buyCompany: (price) => `Köp · ${price}`,
  pass: 'Nej tack',
  done: 'Klar',
  buyShare: (n, price) => `Aktie ${n} · ${price}`,
  buyFund: (price) => `Köp en fond · ${price}`,
  bankHint: 'Du får köpa en aktie och en fond.',
  buildHint: 'Bygg på valfria företag du äger.',
  build: (price) => `Bygg · ${price}`,
  pickDeck: 'Välj en hög',
  auctionPick: 'Exekutiv auktion: välj ett företag att sälja',
  auctionPickHint: 'Företag i en hel koncern är skyddade.',
  bid: (n) => `+${n}`,
  passBid: 'Pass',
  highBid: 'Högsta bud',
  noBids: 'Inga bud än',
  yourBid: 'Din tur att bjuda',
  passesLeft: (n) => (n === 1 ? '1 pass kvar' : `${n} pass kvar`),
  waitingBid: (name) => `${name} bjuder…`,
  mustPay: (n) => `Du vann auktionen. Betala ${n} – sälj saker eller låna om det behövs.`,
  payBid: (n) => `Betala ${n}`,
  admitBluff: (n) => `Jag bluffade · böter ${n}`,
  endTurn: 'Klar',
  inDebt: (n) => `Du är skyldig ${n}. Sälj något eller ta ett lån.`,
  sellBuilding: (n) => `Sälj byggnaden · ${n}`,
  sellFor: (n) => `Sälj · ${n}`,
  sellHint: 'Säljs till banken för fullt värde. Pengar från försäljning räknas inte för att vinna den här turen.',
  yourStuff: 'Dina tillgångar',
  nothingOwned: 'Inget än',
  skip: (name) => `Hoppa över ${name} (frånkopplad)`,
  log: {
    roll: (n, d) => `${n} slog ${d.join(' + ')}`,
    buy: (n, c, a) => `${n} köpte ${c} för ${a}`,
    rent: (n, o, a) => `${n} betalade ${a} i hyra till ${o}`,
    shareDiv: (n, b, s, a) => `${n}: aktie ${s} i ${b} gav ${a}`,
    noShareDiv: (n, b) => `${n}: ingen aktieutdelning i ${b}`,
    fundDiv: (n, b, a) => `${n}: fonderna i ${b} gav ${a}`,
    buyShare: (n, b, s) => `${n} köpte aktie ${s} i ${b}`,
    buyFund: (n, b) => `${n} köpte en fond i ${b}`,
    build: (n, c) => `${n} byggde på ${c}`,
    deposit: (n, a) => `${n} satte in ${a}`,
    withdraw: (n, a) => `${n} tog ut ${a}`,
    loan: (n, a) => `${n} lånade ${a}`,
    repay: (n, a) => `${n} betalade tillbaka ${a}`,
    insurance: (n) => `${n} köpte en försäkring`,
    car: (n, c) => `${n} köpte en ${c.toLowerCase()}`,
    sellCar: (n, c) => `${n} sålde sin ${c.toLowerCase()}`,
    sell: (n, c, a) => `${n} sålde ${c} för ${a}`,
    sellBuilding: (n, c) => `${n} sålde byggnaden på ${c}`,
    sellShare: (n, b, s) => `${n} sålde aktie ${s} i ${b}`,
    sellFund: (n, b) => `${n} sålde en fond i ${b}`,
    swDiv: (n, g, a) => `${n}: ${g} gav ${a} i utdelning`,
    noSwDiv: (n) => `${n}: ingen utdelning den här gången`,
    rate: (r) => `Ny ränta: ${r} %`,
    fundDay: (n, b, a) => `${n}: fondutdelning i ${b} gav ${a}`,
    fundDayNone: (b) => `Fondutdelning i ${b} – ingen har fonder där`,
    interestIn: (n, a) => `${n} fick ${a} i ränta`,
    interestOut: (n, a) => `${n} betalade ${a} i låneränta`,
    card: (n, title) => `${n} drog ”${title}”`,
    insured: (n, title) => `${n} drog ”${title}” – försäkrad!`,
    auction: (n, c) => `${n} måste auktionera ut ${c}`,
    auctionWin: (n, o, c, a) => `${o} köpte ${c} av ${n} för ${a}`,
    auctionKeep: (n, c, a) => `${n} behöll ${c} för ${a}`,
    auctionNone: (n, c) => `Inga bud – ${n} behåller ${c}`,
    bluff: (n, a) => `${n} bluffade! Böter ${a}`,
    writeOff: (n, a) => `${n} är pank – ${a} avskrivs`,
  },
  winnerIs: (name) => `${name} är börskungen!`,
  vipPlayAgain: (name) => `${name} kan starta ett nytt spel.`,
  playAgain: 'Spela igen',
  youWon: 'Du vann!',
  place: (n) => `${n}:${n === 1 || n === 2 ? 'a' : 'e'} plats`,
  activeNews: 'Gäller nu',
  status: {
    pre: 'ska slå', buy: 'funderar på att köpa', bank: 'är på banken', build: 'bygger', atm: 'är vid bankomaten',
    pickDeck: 'väljer en hög', auctionPick: 'väljer ett företag att auktionera ut', auction: 'håller auktion',
    auctionPay: 'väntar på betalning', post: 'avslutar sin tur',
  },
  landedOn: (s) => `På ${s}`,
  shares: 'Aktier',
  youLead: 'Du har högsta budet',
  leads: (n) => `Högst: ${n}`,
  bidAmount: (n) => `Bjud ${n}`,
  ofTarget: (n) => `av ${n}`,
  taken: 'Såld',
  fundsOwned: (n) => (n === 1 ? '1 fond' : `${n} fonder`),
};

export const STRINGS: Dictionary<typeof en> = { en, sv };
export type Texts = typeof en;

/** One line of text for a log entry. */
export function logText(t: Texts, e: LogEntry, name: (id: string | undefined) => string): string {
  const n = name(e.by);
  const a = t.money(e.amount ?? 0);
  const c = e.company !== undefined ? COMPANIES[e.company].name : '';
  const b = e.bank !== undefined ? t.bank(e.bank) : '';
  const card = e.card ? (t.cards[e.card]?.title ?? '') : '';
  const L = t.log;
  switch (e.kind) {
    case 'roll': return L.roll(n, e.dice ?? []);
    case 'buy': return L.buy(n, c, a);
    case 'rent': return L.rent(n, name(e.other), a);
    case 'shareDiv': return L.shareDiv(n, b, e.share ?? 0, a);
    case 'noShareDiv': return L.noShareDiv(n, b);
    case 'fundDiv': return L.fundDiv(n, b, a);
    case 'buyShare': return L.buyShare(n, b, e.share ?? 0);
    case 'buyFund': return L.buyFund(n, b);
    case 'build': return L.build(n, c);
    case 'deposit': return L.deposit(n, a);
    case 'withdraw': return L.withdraw(n, a);
    case 'loan': return L.loan(n, a);
    case 'repay': return L.repay(n, a);
    case 'insurance': return L.insurance(n);
    case 'car': return L.car(n, e.car ? t.cars[e.car] : '');
    case 'sellCar': return L.sellCar(n, e.car ? t.cars[e.car] : '');
    case 'sell': return L.sell(n, c, a);
    case 'sellBuilding': return L.sellBuilding(n, c);
    case 'sellShare': return L.sellShare(n, b, e.share ?? 0);
    case 'sellFund': return L.sellFund(n, b);
    case 'swDiv': return L.swDiv(n, e.group ? t.groups[e.group] : '', a);
    case 'noSwDiv': return L.noSwDiv(n);
    case 'rate': return L.rate((e.rate ?? 1) * 10);
    case 'fundDay': return e.amount ? L.fundDay(n, b, a) : L.fundDayNone(b);
    case 'interestIn': return L.interestIn(n, a);
    case 'interestOut': return L.interestOut(n, a);
    case 'card': return L.card(n, card);
    case 'insured': return L.insured(n, card);
    case 'auction': return L.auction(n, c);
    case 'auctionWin': return L.auctionWin(n, name(e.other), c, a);
    case 'auctionKeep': return L.auctionKeep(n, c, a);
    case 'auctionNone': return L.auctionNone(n, c);
    case 'bluff': return L.bluff(n, a);
    case 'writeOff': return L.writeOff(n, a);
  }
}

/** Is this log entry good or bad for the player it is about? */
export function logTone(e: LogEntry): 'good' | 'bad' | 'neutral' {
  switch (e.kind) {
    case 'shareDiv': case 'fundDiv': case 'swDiv': case 'interestIn': case 'insured': return 'good';
    case 'fundDay': return e.amount ? 'good' : 'neutral';
    case 'rent': case 'interestOut': case 'bluff': case 'writeOff': return 'bad';
    default: return 'neutral';
  }
}
