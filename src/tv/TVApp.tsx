import { Suspense, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { detectLang, isLang, LangContext, useT, type Lang } from '../core/i18n';
import { displayUrl, phoneUrl } from '../core/urls';
import { isAudioBlocked, unlockAudio } from '../core/sound';
import { STRINGS } from '../core/strings';
import { ErrorBoundary, PlayerChip } from '../core/ui';
import { GAMES } from '../games/registry';
import { announceRoomCode, isCastReceiver, startCastReceiver } from './castReceiver';
import type { EngineSnapshot, HostEngine } from './engine';
import { startHost } from './hostNet';

/** The room starts in the TV browser's language; `?lang=sv|en` in the URL overrides it (handy for testing). */
function initialLang(): Lang {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  return isLang(fromUrl) ? fromUrl : detectLang();
}

export function TVApp() {
  const [lang] = useState(initialLang);
  const [engine, setEngine] = useState<HostEngine | null>(null);
  const [failed, setFailed] = useState(false);
  const [receiver] = useState(isCastReceiver);

  useEffect(() => {
    if (receiver) {
      startCastReceiver().catch((err) => console.error('Cast receiver failed', err));
    }
    return startHost(
      lang,
      (e) => {
        setEngine(e);
        announceRoomCode(e.roomCode);
      },
      () => setFailed(true),
    );
  }, [receiver, lang]);

  if (!engine) {
    return (
      <LangContext.Provider value={lang}>
        <Starting failed={failed} />
      </LangContext.Provider>
    );
  }
  return <Room engine={engine} receiver={receiver} />;
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex h-full items-center justify-center p-10 text-center">{children}</div>;
}

function Starting({ failed }: { failed: boolean }) {
  const t = useT(STRINGS);
  return (
    <Centered>
      {failed
        ? <div className="text-4xl text-red-300">⚠️ {t.serverUnreachable}</div>
        : <div className="animate-pulse text-5xl font-bold">{t.starting}</div>}
    </Centered>
  );
}

/** Desktop browsers block audio until the user interacts with the page; a Chromecast doesn't. */
function AudioUnlock() {
  const t = useT(STRINGS);
  const [blocked, setBlocked] = useState(isAudioBlocked);
  if (!blocked) return null;
  return (
    <button
      className="fixed top-4 right-4 rounded-xl bg-yellow-300 px-4 py-2 text-lg font-bold text-indigo-950 shadow-lg"
      onClick={() => {
        unlockAudio();
        setBlocked(false);
      }}
    >
      {t.clickForSound}
    </button>
  );
}

function Room({ engine, receiver }: { engine: HostEngine; receiver: boolean }) {
  const { lobby, game, gameModule } = useSyncExternalStore(engine.subscribe, engine.getSnapshot);

  useEffect(() => {
    document.documentElement.lang = lobby.lang;
  }, [lobby.lang]);

  return (
    <LangContext.Provider value={lobby.lang}>
      <ErrorBoundary>
        {gameModule ? <GameScreen lobby={lobby} game={game} gameModule={gameModule} /> : <Lobby lobby={lobby} />}
      </ErrorBoundary>
      {!receiver && <AudioUnlock />}
    </LangContext.Provider>
  );
}

function GameScreen({ lobby, game, gameModule }: EngineSnapshot & { gameModule: NonNullable<EngineSnapshot['gameModule']> }) {
  const t = useT(STRINGS);
  const View = gameModule.TVView;
  return (
    <div className="relative h-full">
      <Suspense fallback={<Centered><div className="text-4xl">{t.loadingGame(gameModule.text[lobby.lang].title)}</div></Centered>}>
        <View state={game} lobby={lobby} />
      </Suspense>
      <div className="fixed bottom-3 left-4 rounded-xl bg-black/40 px-4 py-2 text-xl">
        {t.join}: <b>{displayUrl()}</b> · {t.code} <b className="tracking-widest text-yellow-300">{lobby.roomCode}</b>
      </div>
    </div>
  );
}

function Lobby({ lobby }: Pick<EngineSnapshot, 'lobby'>) {
  const t = useT(STRINGS);
  const vip = lobby.players.find((p) => p.isVip);
  const connected = lobby.players.filter((p) => p.connected);

  return (
    <div className="flex h-full gap-10 p-10">
      <div className="flex w-2/5 flex-col items-center justify-center gap-6 rounded-[2.5rem] bg-white/10 p-8 text-center shadow-2xl">
        <h1 className="text-5xl font-black tracking-tight text-yellow-300">🎉 {t.appName}</h1>
        <div className="text-2xl">{t.goTo[0]} <b>{displayUrl()}</b> {t.goTo[1]}</div>
        <div className="rounded-3xl bg-white p-4">
          <QRCodeSVG value={phoneUrl(lobby.roomCode)} size={256} style={{ width: '14rem', height: '14rem' }} />
        </div>
        <div className="text-xl text-white/80">{t.orEnterCode}</div>
        <div className="text-8xl font-black tracking-[0.3em] text-yellow-300">{lobby.roomCode}</div>
      </div>

      <div className="flex flex-1 flex-col gap-6">
        <h2 className="text-3xl font-bold">{t.chooseGame}</h2>
        <div className="grid grid-cols-2 gap-5">
          {GAMES.map((g) => {
            const selected = g.id === lobby.selectedGameId;
            return (
              <div
                key={g.id}
                className={`rounded-3xl p-6 transition-all ${selected ? 'scale-105 bg-yellow-300 text-indigo-950 shadow-2xl' : 'bg-white/10'}`}
              >
                <div className="text-6xl">{g.emoji}</div>
                <div className="mt-2 text-3xl font-black">{g.text[lobby.lang].title}</div>
                <div className="mt-1 text-lg opacity-80">{g.text[lobby.lang].description}</div>
                <div className="mt-2 text-base font-semibold opacity-70">{t.playerRange(g.minPlayers, g.maxPlayers)}</div>
              </div>
            );
          })}
          <div className="flex items-center justify-center rounded-3xl border-4 border-dashed border-white/20 p-6 text-2xl text-white/40">
            {t.moreGames}
          </div>
        </div>

        <div className="mt-auto">
          <h2 className="mb-3 text-2xl font-bold">{t.playersCount(connected.length)}</h2>
          <div className="flex min-h-14 flex-wrap gap-3">
            {lobby.players.map((p) => <PlayerChip key={p.id} player={p} size="lg" />)}
            {lobby.players.length === 0 && <div className="animate-pulse text-2xl text-white/60">{t.waitingForPlayers}</div>}
          </div>
          {vip && (
            <div className="mt-4 text-2xl text-white/80">
              👑 <b>{vip.name}</b> {t.vipChooses}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
