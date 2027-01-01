# 🎉 Party Hub – party games on your TV, played with your phones

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Party Hub is a free, open-source take on the "TV + phones" party-game format. The TV
(a Chromecast, or any browser tab) runs the game and everyone plays on their phone.
It is 100 % static: no server, no database, no paid service. Phones connect straight to
the TV over WebRTC, using the free public [PeerJS](https://peerjs.com/) server only to
find each other.

**Languages:** English 🇬🇧 and Swedish 🇸🇪. A room starts in the TV browser's language
(falling back to English). The VIP (the first player in the room) can switch it in the lobby,
and the TV, every phone and the word list follow it.

**Games**

| Game | Players | Description |
| --- | --- | --- |
| 🗣️ **Word Rush** (*Ordjakten*) | 2–16 | Teams race the clock: describe the secret word to your teammates without saying it. |
| 🏝️ **Everlands** | 3–6 | Settle islands, trade resources and sail to new shores. A trading and building game for 3–6 players. |
| 🃏 **Cheeky Cards** (*Fräckt & Fyndigt*) | 3–16 | Fill in the blank with the funniest card from your hand. A judge (or everyone) picks the winner. |
| 📈 **Stock Fever** (*Aktiefeber*) | 2–6 | Race around the board buying companies, bank shares and funds. Be first to reach the target capital. |
| 🛷 **Doodle Downhill** (*Klotterbacken*) | 1–12 | Draw a sled track on your phone that lands the stunt contract, then watch everyone's runs on the TV. |
| 🎭 **Secret Alliance** (*Hemliga alliansen*) | 5–10 | A hidden-role game. The Alliance (blue) tries to pass 5 blue policies or find the Secret Leader; the Traitors (red) bluff their way to 6 red policies. |
| 💥 **Wreck Rally** (*Kraschrallyt*) | 1–8 | Everyone races at once on ridiculous vehicles through saws, spikes and mines, using the phone as a gamepad. Cartoon gore included. |
| 🚂 **Mexican Train** | 2–8 | Build domino trains on the TV while keeping your hand private on your phone; finish each round with the fewest pips. |
| 🃏 **Stack Sprint** | 2–6 | Race to empty your private stock pile by playing cards from your phone onto ascending shared stacks on the TV. |

## Run locally

Requires Node.js 20.19 or newer.

```bash
npm install
npm run dev
```

- **TV:** open `http://localhost:5173/tv/` (click "🔊 Click for sound" to enable sound).
  Add `?lang=sv` or `?lang=en` to override the browser's language.
- **Phones:** scan the QR code on the TV (phones must be on the same Wi-Fi), or tap the scan button
  next to the room code in the app. You can also
  test on one computer by opening `http://localhost:5173/` in a few separate windows.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server, reachable on your LAN |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` | Lint ([oxlint](https://oxc.rs)) |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Typecheck and build to `dist/` |
| `npm run check` | Lint, test and build: run this before opening a PR |

## Deploy to GitHub Pages (free)

1. Fork or push this repo to GitHub.
2. In the repo, go to **Settings → Pages → Source: GitHub Actions**.
3. Each push to `main` is linted, tested, built and published to
   `https://<user>.github.io/<repo>/`. The TV page is at `https://<user>.github.io/<repo>/tv/`.

You can play on the TV before you register a Cast app: open the `/tv/` page in Chrome on a
computer and choose **⋮ → Cast… → Cast tab**.

## Native Chromecast app (optional)

1. In the [Google Cast SDK Developer Console](https://cast.google.com/publish), choose
   **Add new application → Custom Receiver**.
2. Set the receiver URL to `https://<user>.github.io/<repo>/tv/?receiver=1`.
3. Copy the **Application ID**. In the GitHub repo, open **Settings → Secrets and variables →
   Actions → Variables** and add `CAST_APP_ID` with your ID, then run the deploy again.
   The App ID is not a secret: it ends up in the public JavaScript anyway.
4. Until the app is published, register your Chromecast's serial number under **Devices**
   in the console and restart the Chromecast. This can take about 15 minutes.
   - **TVs with Chromecast / Google TV built in** have several serial numbers. You need the
     **Cast (software) serial**, not the one on the label. The easiest way to find it is to open
     the Cast Developer Console in Chrome on a computer, choose **⋮ → Cast… → Cast tab**, and pick
     the TV. The serial is then shown on screen and read aloud.
   - After the device says *Ready For Testing*, **unplug the TV/Chromecast from power** for
     10 seconds. Restarting from the menu is often not enough.
   - Leave **Supports casting to audio-only devices** unchecked in the app settings; the game
     needs a screen.
5. Open the site in Chrome on Android or desktop and tap **Cast to TV**. When you cast,
   the room code is filled in automatically on your phone. If no Chromecast can start the app
   (different Wi-Fi, or the device isn't registered or restarted yet), the phone says so.

To use the Cast button locally, create `.env.local` containing `VITE_CAST_APP_ID=XXXXXXXX`
(the file is git-ignored). The Chromecast always loads the **deployed** receiver URL.

> On iPhone, browsers can't start a Cast session, but iPhones can always **join** a game
> with the room code or QR code.

## Architecture

```
index.html            → src/phone/   Join form, cast button, controller UI
tv/index.html         → src/tv/      Authoritative host: room, players, game state
src/core/             Shared protocol, i18n, hub strings, sound (Web Audio), UI helpers
src/games/registry.ts List of games
src/games/<game-id>/  One folder per game (plugin)
```

- **The TV is authoritative.** Phones send intents (`JOIN_ROOM`, `SELECT_GAME`, `START_GAME`,
  `END_GAME`, `SET_LANG`, `KICK_PLAYER`, `PLAYER_ACTION`, `LEAVE_ROOM`). The TV broadcasts
  `STATE_SYNC` (public state) and sends `PRIVATE_PAYLOAD` only to the player it belongs to
  (for example the secret word).
- **Reconnecting:** each phone creates a random secret and keeps it in `sessionStorage`.
  After a refresh or a dropped connection, the secret gets the same seat back. Other
  phones only ever see a public id (`p1`, `p2`, …), so nobody can take over someone else's
  seat. A heartbeat detects dead connections, and the VIP keeps the role for 20 s while
  reconnecting. If the TV's own link to the signaling server drops and comes back, it keeps the same
  game and listens for phones only once, so each phone action is applied exactly once.
- **Leaving / renaming:** *Menu → Leave room / change name* removes the player immediately.
  The room code is remembered, so they can rejoin under a new name.
- **Kicking:** the VIP can tap a player in the lobby to remove them from the room.
- **Screen stays on:** while connected, the phone uses the Screen Wake Lock API (needs HTTPS).
  On iOS, or where the wake lock isn't available, it also plays a tiny muted looping video.
  That video must start inside a tap, so after an automatic reconnect it starts on the next tap.
- **Full screen / install:** on Android, tapping **Join** switches the phone to full screen
  (the room menu has a toggle). The site is also an installable web app: use **Install app**
  on the join screen or Chrome's *Install* menu item, and it opens full screen from the home
  screen. On iPhone, use Safari's *Share → Add to Home Screen* (Safari doesn't allow full
  screen for regular pages).
- **Phone stuck on "Found the room but couldn't link up with the TV":** newer Chrome versions
  ask for permission to reach devices on the local network. The phone asks for this right
  away when you tap **Join** – tap **Allow** and it reconnects immediately. If it was denied,
  the phone can't connect to the TV over Wi-Fi (mobile data still works). Allow it under
  *Site settings → Local network access* in Chrome, or in Android's app permissions for the browser.
- **Chromecast:** `/tv/?receiver=1` (or a Chromecast user agent) starts the CAF receiver
  without a media player. The casting phone asks for the room code over the
  `urn:x-cast:se.partyhub.room` channel.
- **Second TV (remote play):** `/tv/?watch=CODE` turns any browser into an extra screen for an
  existing room. You can also open it via *Use this screen as a second TV* on the join screen.
  It sends `JOIN_DISPLAY` instead of `JOIN_ROOM`, so it doesn't take a seat and can't act. It
  receives the same `STATE_SYNC` as the phones plus every sound the TV plays (`SOUND`), and
  never gets private data. Friends somewhere else watch it (for example on a call or on their
  own TV) and join with their phones as usual, using the room code or the QR code it shows.
  Up to 8 extra screens are allowed, and the main TV's lobby shows how many are connected.
  - **Casting a second screen from a phone (Android/Chrome):** tap *Cast to TV* and pick your own
    TV. It shows a new, empty room. Then type the *host's* room code and your name and join. The
    phone sends `WATCH` over the cast channel, and the Chromecast becomes a second screen for that
    room. It switches only if nobody has joined its own room yet.
  Everything is peer-to-peer over the free public STUN servers. On very strict networks (some
  corporate or mobile networks) the link can fail, and only a paid TURN relay would fix that.

### Translations

- Hub texts are in `src/core/strings.ts`, and each game has its own `strings.ts`.
  The Swedish dictionary is typed as `typeof en`, so the compiler reports any missing keys.
- To add a language, add its code to `LANGS` and `LANG_LABELS` in `src/core/i18n.ts`, then
  add a dictionary to every `strings.ts` and a word list such as `words.de.ts` for games that need one.

### Adding a new game

1. Create `src/games/<my-game>/` with:
   - `host.ts`: a class that implements `GameHost` (`getPublicState`, `getPrivateState`,
     `handleAction`, `dispose`). Call `ctx.update()` after every change. **Treat every action as
     untrusted input**: check who sent it and validate every field.
   - `TVView.tsx` / `PhoneView.tsx`: default-exported components (`TVGameProps`, `PhoneGameProps`).
     Use the `tvNow()` prop instead of `Date.now()` for countdowns, so second TVs and phones stay in sync.
     Use `useT(STRINGS)` for texts.
   - `strings.ts`: the game's texts, including `title` and `description`, for every language.
   - `index.ts`: a `GameModule` that uses `lazy()` for the views and
     `loadHost: (lang) => import('./host')…`.
2. Add it to `GAMES` in `src/games/registry.ts`. It then appears in the TV menu.

### Word Rush rules

- Teams are flexible, with 2 or more players per team. Clue-givers rotate within each team,
  and disconnected players are skipped.
- The VIP sets the number of teams, the time per turn, the target score and the cost of a pass.
- The word lists are `src/games/word-rush/words.en.ts` and `words.sv.ts`, one word per line.
- The winner is decided only after every team has had the same number of turns. A tie means another round.
- After a turn, the clue-giver can tap words to correct mistakes, for example a word guessed
  right as the buzzer went.
- The TV shows each word live as soon as it's marked correct or passed, so the audience can
  follow along. The word currently being described is never sent to the TV or to other phones.
- If the clue-giver leaves mid-turn, the turn ends. If they leave before starting, the next teammate takes over.

### Everlands rules

- Classic island-settling rules with seafaring: roads and ships (ships go along coasts and open
  sea, the last ship of an open route can be moved – on the phone you first tap the ship, then where it should sail – and roads and ships connect anywhere; there is
  no limit on how many you build), villages, cities, development cards, bandit and pirate (the pirate
  steals from villages and cities on its coast as well as from ships beside it, and a harbor whose
  water it sits on can't be used), longest route
  (roads + ships), largest army, and wildlands (a patchwork tile of every terrain: pick any resource).
- The start is villages only: each player places 2 villages in snake order (no starting roads), and
  the second village pays out its neighbouring resources.
- Villages only go on every other corner of the grid (the top corner of a hex and its two lower side
  corners). Any two villages are therefore an even number of roads/ships apart, and each harbor has
  exactly one usable corner, where its pier starts.
- The map is generated each game: a home island sized for the player count (19 hexes for 3–4,
  30 for 5–6) plus plenty of smaller outer islands (47 tiles in 8 groups for 3–4 players, 73 in 13
  for 5–6), so a little over half the board is land, with harbors on the coast. The VIP can reroll it in setup.
- Settling on an outer island for the first time is worth 2 bonus VP. The default target is 15 VP (adjustable).
- The TV shows a fullscreen tilted board. The board is sized to fill a 16:9 screen (12×10 hexes
  for 3–4 players, 15×13 for 5–6), so every whole tile you see is playable land or sea (and fogged
  with Fog of war). Around it is a ring of sea tiles cut by the screen edge. They are never fogged and
  still give fish, but only their corners and sides that touch a whole tile can be built on.
  The board is alive: waves roll, fish swim, fog clouds drift, sheep wander and graze, trees, grass and wheat sway, ships rock and chimneys smoke. Dice rolls appear as a big overlay, the producing tiles
  light up, and resource cards (fish too) fly from the tiles to the players who got them; so do cards found under the fog, while scouting or picked from wildlands. Cards the bandit or pirate keeps head for their owners, then turn back into the thief with a mocking laugh (which also plays when a player is robbed). New victory points fly in afterwards as golden trophies, and a bought development card flips out of the deck to its buyer. Trades show both names with the cards flying between them, moving the bandit or pirate plays a warning sound, and the longest route, largest army and new islands are announced with a medal and a fanfare. New buildings land
  with an animation and a sound. Each phone plays a "ka-ching" when you receive resources. Each phone shows a flat, zoomable board (pinch/drag).
  It eases in on the spots you can pick but can still be panned and zoomed out, and nothing is placed until you tap the confirm button.
- **Performance:** the still terrain, waves and fog clouds are plain SVG layers, each in its own compositor layer
  (`will-change` + `contain`), so the browser rasterises them once and slides the wave and cloud layers without repainting
  thousands of shapes. Only some trees, plants and sheep move, and these small motions pause on the TV while cards fly or an
  overlay (dice, trade, medal) shows. Overlays and labels use solid semi-transparent backgrounds instead of background blur,
  and animations don't animate blur filters. The board sits on a sea-coloured backdrop (so a layer a weak GPU drops for a
  frame shows sea, not black), and on a Chromecast only one wave and one cloud layer move.
- **Soundscape** (`music.ts`): calm, modal music in the spirit of strategy-game scores (string pad, harp, flute,
  bass, then frame drums and horn as the leader nears the target), with quiet gaps between pieces, plus sea swells and birds.
  Everything is generated in the browser: each music piece and a seamless sea loop are rendered ahead of time in an
  `OfflineAudioContext` at 22 kHz, so live playback is just one buffer per layer. Only short bird calls are made live.
  The sea and birds follow the board: more open water makes the surf swell, land coming out of the fog brings more
  birds (gulls over open sea, songbirds over land), and nature fades down on the winner screen.
  The VIP sets the TV's music and sea/bird volume (off, 1–4) from the phone, in setup and during the game. The volume is
  part of the game settings, so it is kept in saves and save files, and the VIP's phone remembers it for new games.
  Second screens play the same soundscape.
- Hands are private: other phones and the TV only see how many cards each player has.
- **Save & resume:** at the start of every turn the TV sends a save of the whole game to the VIP's
  phone, which keeps it in the browser (localStorage). Nothing is stored online. If the TV crashes or
  you stop for the night, the VIP opens Everlands again and taps **Resume** in setup. Each player then
  taps their old colour on their phone, and the game continues with that turn's roll. The VIP can
  continue without players who don't come back; their seats are skipped. Winning deletes the save.
- **Save files:** during the game the VIP can tap **Save backup** at the bottom of the phone screen
  to download the save as a `.json` file, or share it (e.g. to a friend or Drive) on phones that
  support it. In setup, **Open save file** on any phone loads such a file so it can be resumed there,
  even if the browser data was cleared. The file is checked on the phone and again on the TV.
- **Extra rules:** optional rules are listed in src/games/everlands/features.ts. Each one is
  added in its own commit and is on by default; the VIP can switch each one off before the game starts. That makes
  it easy to disable a feature that turns out unbalanced, or to remove it with git revert.
  - **Auto-placed start:** the starting villages are placed automatically in the usual snake
    order. Each player's two villages are planned as a pair a few road steps apart over land.
    The game picks one pair per player so that pairs are as equal as possible (dice odds and
    resource variety), no two players share a tile, and the player who goes first gets the weakest pair. The TV shows each village landing, then the first player rolls.
  - **Fog of war:** the whole map starts hidden. The game knows the map, so it drafts everyone's
    starting villages fairly (as with Auto-placed start), always next to land. Building villages, roads or ships (or
    moving a ship) reveals the tiles around them, and each newly revealed resource tile has a 50%
    chance to give 1 card. The island bonus is off.
  - **Fishing:** on a roll of 2, 3, 11 or 12, every sea tile next to a village gives 1 fish (a city
    gives 2); the pirate blocks its tile. Fish can't be built with, but trades 4:1 with the bank for
    any resource and can be offered to other players. Fish counts toward the 7-card discard limit
    and can be stolen.
  - **Random world:** a completely random map. The same tiles and numbers are scattered as islands
    of at least 2 tiles each, with harbors spread along all coasts. Every island counts as home:
    you may start anywhere and there is no island bonus.
  - **Metropolis:** a third building level. Upgrade one of your cities for the cost of a village plus a city
    (1 timber, 1 clay, 1 wool, 3 grain and 3 ore; the city piece returns to your supply). A metropolis collects 3 cards per
    roll (fish too) and is worth 3 VP. Max 3 per player.
  - **Scouting:** every road or ship you build (including free ones from Road Building) has a
    25% chance to find 1 card from one of the two tiles beside it (50/50 which; if only one of them
    can give anything, that one). Sea gives fish only with *Fish*, wildlands give any card, and
    tiles under the bandit or pirate give nothing. Works with or without fog.
  - **Bandit's friend:** a new development card (3 in the large deck, 2 in the small). Play it
    (also before rolling) to befriend the bandit: until the bandit is next moved, every card it
    keeps from a roll goes to you instead. The bandit wears your colour and a heart on the
    board. Moving the pirate doesn't end the friendship.

### Cheeky Cards rules

- Each round shows a question card with one or two blanks. Everyone has 8 answer cards and
  plays the one (or two, for *Pick 2*) that make the funniest sentence.
- **Judging** (chosen by the VIP): a **rotating judge** reveals the cards one by one and picks
  the winner, or **everyone votes** (you can't vote for your own card, and ties all score).
- **Blank cards:** write your own answer on the phone.
- **Swap:** trade your whole hand for new cards. It costs 1 point.
- **18+ deck:** off by default. The VIP can add it in the setup.
- The first player to reach the target score wins.
- The decks are in `src/games/cheeky-cards/cards.en.ts` and `cards.sv.ts`. Family deck:
  60 questions and 240 answers. 18+ deck: 40 questions and 160 answers.

### Stock Fever rules

A digital take on the classic Swedish stock-market board game, played on a 40-square board.

- **Start:** every player gets 600,000. The board has 20 companies in 6 groups, 6 foreign banks and
  special squares. Without a car you roll 1 die. The old banger (50,000) always rolls 2 dice.
  The sports car (300,000) lets you choose 1 or 2. Your piece walks, drives the old banger or the
  sports car along the street inside the board. Cars and insurance can be bought at any time in
  your own turn, also after rolling. The faint chart in the middle of the board shows the interest
  rate history.
- **Companies:** buy an unowned company you land on, or pay rent to its owner. Rent doubles when
  the owner has the whole group (marked ×2 on the board). On the **Build** square you may build on one of your companies,
  which raises its rent.
- **Foreign banks:** each bank sells 6 shares (numbered 1–6) and 6 funds. You may buy one share
  and one fund per visit. When you land on a bank, your funds there pay out automatically. If you
  own shares there, roll 1 die: if it shows one of your share numbers, roll 2 dice and get the sum
  times that share's multiplier.
- **Dividend squares:** *Swedish dividend* pays for one of your company groups, chosen by dice.
  *Fund day* pays every fund holder of one bank, also chosen by a die.
- **ATM:** deposit savings (steps of 100,000, up to 1,000,000), withdraw, or repay loans.
  Then draw a card. You can take up to 3 loans of 50,000 at any time.
- **Interest:** the *New rate* square rolls the rate (10–60 %). Everyone stops on **Market news**
  at the end of each lap. There you earn interest on savings, pay interest on loans and draw a
  news card.
- **Cards:** three piles (ATM, bank inspection and market news). The *Any card* square
  lets you pick the pile. Insurance (150,000) protects you from the bad cards. The card texts
  are original.
- **Forced auction:** sell one of your companies to the highest bidder. Bids go up in steps of at
  least 5,000, and two passes put you out. Each bidder has a countdown (default 5 s, set by the
  VIP; the first bidder gets double). Running out of time counts as a pass. If the winner cannot pay, they are fined 50,000 for
  bluffing and the auction is run again without them.
- **Win:** at the end of your turn, have capital (cash + savings − loans) at or above the target
  (default 4,000,000). Money from this turn's sales does not count. Or own a complete group and
  reach the lower group target (default 1,500,000). The VIP sets both targets.
- **Dice:** every roll (moving, dividends, rates, fund day) is made by pressing a button on the
  phone. The TV shows each event in turn, with money flying between the players.
- **Private money:** cash, savings, loans and insurance are only shown on your own phone. At the
  end the TV shows the winner and the final placing, while each player sees their own capital and
  net worth on their phone.
- **Save & resume:** the VIP's phone saves the game at the start of every turn. Resume it from the
  setup screen, or download or share the save file and open it on any phone later.
- Card data and certificate values are in `src/games/stock-fever/rules.ts`. The texts are in
  `strings.ts`.
- On the phone, the Everlands map does not animate, to save battery. The TV keeps all the animations.

### Doodle Downhill rules

- **Each round** has a course and a stunt contract, for example "1 front flip + reach the flag".
  The VIP picks 3, 5 or 8 rounds and 60, 90 or 120 seconds of drawing time (default 90).
- **Draw on your phone**, preferably in landscape. Use one finger to draw and two fingers to zoom
  and pan. Line ends snap to nearby lines. The ink is limited. Boost lines (amber) speed up the
  sled but cost double ink. The Erase tool rubs out parts of a line and refunds the ink. Undo steps
  back through every change (including erases and Clear). Test runs are unlimited. The TV shows the
  course full-screen.
- **Hand in** when you are happy. You can keep editing until everyone has handed in. When time
  runs out, the current drawing is handed in automatically.
- **Showcase:** the TV replays every run one by one, starting with the lowest total score. The
  physics are deterministic, so the run on the TV is exactly the same as your test run.
- **Flips** count only when the sled lands cleanly on its skis. Crests throw the sled forward and
  kickers spin it backwards. Riding through a loop on the track is not a flip. Landing upside down
  or hitting a hazard is a crash.
- **Rides:** tap the ride button in the toolbar to pick a Wooden Sled (balanced), Shopping Cart
  (flips easily), Bathtub on Skis (heavy: slow on the flat, fast on steep drops), Rocket
  Wheelchair (built-in thrust, high top speed) or Porta-Potty (tall and awkward). Your test runs
  use the same ride, so they still match the TV exactly.
- **Course props:** pink trampolines launch the sled, cyan boost pads give a kick forward, fans
  blow you upward for extra air, and bowling pins and snowmen near the finish just scatter (they
  never block a run).
- **Wipeouts:** a crash throws the rider out as a ragdoll in slow motion. Every impact leaves a
  cartoon splat, and a "RIP" tombstone marks where they stopped. The splats stay for everyone's
  runs in the same round and are cleared at the next round.
- **Style points:** while someone else's run plays, the other phones can tap Clean!, Pure chaos!
  or 10/10 wipeout! once per run. Each vote gives that player +25 points, even if they crashed.
- **Points:** +100 per required flip and +50 per extra flip. Without the finish, flips give half
  points. Reaching the flag gives +150, up to +50 for unused ink, and +100 for completing the whole
  contract.
- Levels and contracts are in `src/games/doodle-downhill/levels.ts`. The physics are in
  `physics.ts`.

### Secret Alliance rules

- **Roles:** everyone secretly gets a role on their phone (press and hold to peek). Players are on
  the Alliance (blue, torch icon), the Traitors (red, crown icon), or are the Secret Leader, who is a
  Traitor. Traitors and the Leader know each other; Alliance members know nobody. Team sizes:
  5–6 players → 2 Traitors, 7–8 → 3, 9–10 → 4 (always including the Leader).
- **Each round** the President (rotating in seat order) nominates a Chancellor. Everyone else votes
  YES or NO on their phone; the votes are shown on the TV. A majority of YES elects the government.
- **Term limits:** the last elected Chancellor cannot be nominated. With more than 5 players alive,
  the last elected President cannot be nominated either.
- **Policies:** the deck has 6 blue and 11 red policies. The President draws 3 and taps the 2 to
  send to the Chancellor; the third is discarded. The Chancellor taps the one to enact; the other is
  discarded.
  Lying about the cards is allowed.
- **Three rejected governments in a row** enact the top policy of the deck. That policy gives no
  power, and the term limits reset.
- **Red board powers:** they depend on the number of players.
  - 5–6 players: –, –, Next President, Eliminate, Eliminate.
  - 7–8 players: –, Investigate, Next President, Eliminate, Eliminate.
  - 9–10 players: Investigate, Investigate, Next President, Eliminate, Eliminate.
  - Investigate secretly shows the President the player's role card: Alliance, Traitor or Secret Leader.
  - Eliminations play a pistol-shot animation on the TV. The roles stay secret unless the player was the Leader.
- **Winning:** the Alliance wins with 5 blue policies or by eliminating the Secret Leader. The
  Traitors win with 6 red policies.

### Wreck Rally rules

- **Real-time race:** everyone drives at the same time. The TV runs the physics
  ([planck.js](https://piqnt.com/planck.js/)) and each phone becomes a landscape gamepad with Lean back,
  Lean forward, Brake and Gas pads, plus Special, Eject and Respawn buttons.
- **Vehicles** (each player picks one, and can change between races): Rocket Wheelchair (rocket
  boost), Segway Sales Rep (jump), Shopping Cart (melon cannon), Mobility Scooter (drop a mine), Dad
  Bike + Kid (yeet the kid), Ride-on Mower (wheelie hop), Office Chair (fire-extinguisher boost), Turbo
  Toilet (flush jump) and Unicycle Clown (shock-wave honk).
- **Courses:** Sunday Drive, The Meat Grinder, Big Air and Toxic Valley. They contain saws, spike pits,
  crushers, wrecking balls, cannons, mines, exploding barrels, acid, boost pads and trampolines.
- **Dying:** hard hits, hazards, rivals and their specials break the rider apart. Respawn on your
  phone; the corpse and the stains stay on the course. The camera follows the leader, and anyone
  who falls off-screen is brought back near the pack.
- **Race end:** when everyone has finished, 20 s after the first finisher, or after 2:30.
- **Points:** 10 / 7 / 5 / 4 / 3 / 2 for 1st–6th place, 1 for any other finisher, plus 2 per rival
  you kill. Most points after 3, 5 or 7 races (set by the VIP) wins.

## Security & privacy
See [SECURITY.md](SECURITY.md). In short: room codes are short and guessable, so this is
meant for casual play; the VIP can kick unwanted players. Peers in a room can see each
other's IP addresses (normal for WebRTC). No data is stored on any server.

## Contributing

Issues and pull requests are welcome. Please run `npm run check` before opening a PR.

## License

[MIT](LICENSE). Party Hub is an independent hobby project and is not affiliated with any
commercial party-game publisher.
