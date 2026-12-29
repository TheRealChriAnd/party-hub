import { Suspense, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Crown, LoaderCircle, TriangleAlert, Users, Volume2 } from 'lucide-react';
import { detectLang, isLang, LangContext, useT, type Lang } from '../core/i18n';
import { displayUrl, phoneUrl } from '../core/urls';
import { isAudioBlocked, unlockAudio } from '../core/sound';
import { STRINGS } from '../core/strings';
import { ErrorBoundary, Logo, PlayerChip } from '../core/ui';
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
  return <div className="animate-enter flex h-full flex-col items-center justify-center gap-8 p-10 text-center">{children}</div>;
}

function Starting({ failed }: { failed: boolean }) {
  const t = useT(STRINGS);
  return (
    <Centered>
      <Logo className="text-5xl" />
      {failed ? (
        <div className="flex max-w-3xl items-center gap-4 text-3xl text-rose-200">
          <TriangleAlert className="size-10 shrink-0 text-bad" /> {t.serverUnreachable}
        </div>
      ) : (
        <div className="flex items-center gap-3 text-2xl text-white/50">
          <LoaderCircle className="size-7 animate-spin" /> {t.starting}
        </div>
      )}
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
      className="btn btn-secondary animate-enter fixed top-5 right-5 z-10 px-4 py-2 text-lg backdrop-blur-xl"
      onClick={() => {
        unlockAudio();
        setBlocked(false);
      }}
    >
      <Volume2 className="size-5" /> {t.clickForSound}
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
      <Suspense
        fallback={(
          <Centered>
            <div className="flex items-center gap-3 text-3xl text-white/60">
              <LoaderCircle className="size-8 animate-spin" /> {t.loadingGame(gameModule.text[lobby.lang].title)}
            </div>
          </Centered>
        )}
      >
        <View state={game} lobby={lobby} />
      </Suspense>
      {gameModule.showJoinInfo?.(game) && (
      <div className="animate-enter fixed bottom-4 left-5 flex items-center gap-3 rounded-full border border-white/10 bg-black/40 px-5 py-2 text-lg text-white/55 backdrop-blur-xl">
        <span>{t.join}: <b className="font-semibold text-zinc-100">{displayUrl()}</b></span>
        <span className="h-4 w-px bg-white/15" />
        <span>{t.code} <b className="font-semibold tracking-[0.25em] text-accent">{lobby.roomCode}</b></span>
      </div>
      )}
    </div>
  );
}

function Lobby({ lobby }: Pick<EngineSnapshot, 'lobby'>) {
  const t = useT(STRINGS);
  const vip = lobby.players.find((p) => p.isVip);
  const connected = lobby.players.filter((p) => p.connected);

  return (
    <div className="flex h-full gap-10 p-12">
      <aside className="card animate-enter-scale flex w-[38%] flex-col items-center justify-center gap-7 rounded-[2rem] p-10 text-center">
        <div className="text-2xl leading-snug text-white/60">
          {t.goTo[0]} <b className="font-semibold text-zinc-100">{displayUrl()}</b> {t.goTo[1]}
        </div>
        <div className="rounded-[1.75rem] bg-white p-4 shadow-[0_30px_80px_-30px_rgb(251_191_36/0.45)]">
          <QRCodeSVG value={phoneUrl(lobby.roomCode)} size={256} bgColor="#ffffff" fgColor="#0a0a0b" style={{ width: '14rem', height: '14rem' }} />
        </div>
        <div className="text-lg text-white/45">{t.orEnterCode}</div>
        <div className="flex gap-3" aria-label={lobby.roomCode}>
          {lobby.roomCode.split('').map((ch, i) => (
            <span
              key={i}
              className="animate-enter grid h-[6.5rem] w-[5.25rem] place-items-center rounded-2xl border border-white/10 bg-white/[0.04] text-7xl font-semibold text-accent"
              style={{ animationDelay: `${150 + i * 70}ms` }}
            >
              {ch}
            </span>
          ))}
        </div>
      </aside>

      <main className="flex flex-1 flex-col gap-10">
        <header className="animate-enter"><Logo className="text-3xl" /></header>

        <section className="animate-enter" style={{ animationDelay: '100ms' }}>
          <h2 className="eyebrow mb-4 text-base">{t.chooseGame}</h2>
          <div className="grid grid-cols-2 gap-5">
            {GAMES.map((g) => {
              const selected = g.id === lobby.selectedGameId;
              const Icon = g.icon;
              return (
                <div
                  key={g.id}
                  className={`flex flex-col gap-3 rounded-[1.75rem] border p-7 transition-all duration-500 ${
                    selected ? 'border-accent/50 bg-accent/[0.07] shadow-[0_30px_80px_-40px_rgb(251_191_36/0.5)]' : 'border-white/[0.08] bg-white/[0.03]'
                  }`}
                >
                  <span className={`grid size-16 place-items-center rounded-2xl transition-colors duration-500 ${selected ? 'bg-accent text-ink' : 'bg-white/[0.06]'}`}>
                    <Icon className="size-8" strokeWidth={1.75} />
                  </span>
                  <div className="text-3xl font-semibold tracking-tight">{g.text[lobby.lang].title}</div>
                  <div className="text-lg leading-snug text-white/55">{g.text[lobby.lang].description}</div>
                  <div className="flex items-center gap-2 text-base text-white/40">
                    <Users className="size-5" /> {t.playerRange(g.minPlayers, g.maxPlayers)}
                  </div>
                </div>
              );
            })}
            <div className="grid place-items-center rounded-[1.75rem] border border-dashed border-white/10 p-7 text-xl text-white/30">
              {t.moreGames}
            </div>
          </div>
        </section>

        <section className="animate-enter mt-auto" style={{ animationDelay: '200ms' }}>
          <h2 className="eyebrow mb-4 text-base">{t.playersCount(connected.length)}</h2>
          <div className="flex min-h-14 flex-wrap gap-3">
            {lobby.players.map((p) => <PlayerChip key={p.id} player={p} size="lg" />)}
            {lobby.players.length === 0 && <div className="animate-breathe text-2xl text-white/45">{t.waitingForPlayers}</div>}
          </div>
          {vip && (
            <div className="mt-5 flex items-center gap-3 text-xl text-white/55">
              <Crown className="size-6 text-accent" /> <span><b className="font-semibold text-zinc-100">{vip.name}</b> {t.vipChooses}</span>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
