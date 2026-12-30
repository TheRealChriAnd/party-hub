import { Suspense, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Crown, LoaderCircle, MonitorPlay, TriangleAlert, Users, Volume2 } from 'lucide-react';
import { detectLang, isLang, LangContext, useT, type Lang } from '../core/i18n';
import { displayUrl, phoneUrl } from '../core/urls';
import { isAudioBlocked, unlockAudio } from '../core/sound';
import { STRINGS } from '../core/strings';
import { ErrorBoundary, Logo, PlayerChip } from '../core/ui';
import { GAMES, getGame } from '../games/registry';
import { normalizeRoomCode } from '../core/ids';
import { errorText, GameClient, type ClientError } from '../phone/client';
import { announceRoomCode, isCastReceiver, onWatchRequest, startCastReceiver } from './castReceiver';
import type { EngineSnapshot, HostEngine } from './engine';
import { startHost } from './hostNet';

/** The room starts in the TV browser's language; `?lang=sv|en` in the URL overrides it (handy for testing). */
function initialLang(): Lang {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  return isLang(fromUrl) ? fromUrl : detectLang();
}

/** `/tv/?watch=CODE` mirrors an existing room (second TV) instead of hosting a new one. */
export function TVApp() {
  const [watch, setWatch] = useState(() => new URLSearchParams(location.search).get('watch'));
  const [receiver] = useState(isCastReceiver);
  useEffect(() => {
    if (receiver) startCastReceiver().catch((err) => console.error('Cast receiver failed', err));
  }, [receiver]);
  return watch === null ? <HostTV receiver={receiver} onWatch={setWatch} /> : <SecondTV key={watch} initialCode={watch} receiver={receiver} />;
}

function HostTV({ receiver, onWatch }: { receiver: boolean; onWatch(code: string): void }) {
  const [lang] = useState(initialLang);
  const [engine, setEngine] = useState<HostEngine | null>(null);
  const [failed, setFailed] = useState(false);

  // A phone casting to this TV joined another room: mirror that one, unless someone already joined ours.
  useEffect(() => onWatchRequest((raw) => {
    const code = normalizeRoomCode(raw);
    if (code.length !== 4 || code === engine?.roomCode) return;
    if (engine && engine.getSnapshot().lobby.players.length > 0) return;
    onWatch(code);
  }), [engine, onWatch]);

  useEffect(() => {
    return startHost(
      lang,
      (e) => {
        setEngine(e);
        announceRoomCode(e.roomCode);
      },
      () => setFailed(true),
    );
  }, [lang]);

  if (!engine) {
    return (
      <LangContext.Provider value={lang}>
        <Starting failed={failed} />
      </LangContext.Provider>
    );
  }
  return <HostRoom engine={engine} receiver={receiver} />;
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
      className="btn btn-secondary animate-enter fixed top-5 right-5 z-10 px-4 py-2 text-lg"
      onClick={() => {
        unlockAudio();
        setBlocked(false);
      }}
    >
      <Volume2 className="size-5" /> {t.clickForSound}
    </button>
  );
}

function HostRoom({ engine, receiver }: { engine: HostEngine; receiver: boolean }) {
  const snapshot = useSyncExternalStore(engine.subscribe, engine.getSnapshot);
  return <Room {...snapshot} tvNow={Date.now} receiver={receiver} />;
}

function SecondTV({ initialCode, receiver }: { initialCode: string; receiver: boolean }) {
  const [client] = useState(() => new GameClient(true));
  const state = useSyncExternalStore(client.subscribe, client.getState);
  const [lang] = useState(initialLang);
  const [code, setCode] = useState(() => normalizeRoomCode(initialCode) || (client.storedSession()?.roomCode ?? ''));

  useEffect(() => {
    // A link with the code (or a refresh) connects right away.
    const start = normalizeRoomCode(initialCode) || client.storedSession()?.roomCode;
    if (start?.length === 4) client.join(start, 'display');
    return () => client.leave();
  }, [client, initialCode]);

  const { lobby } = state;
  const live = lobby && (state.status === 'connected' || state.status === 'reconnecting');
  const watching = live ? lobby.roomCode : null;
  useEffect(() => {
    // Tell the casting phone which room this TV now shows.
    if (receiver && watching) announceRoomCode(watching);
  }, [receiver, watching]);
  if (live) {
    const gameModule = getGame(lobby.activeGameId);
    return (
      <>
        <Room lobby={lobby} game={state.game} gameModule={gameModule && state.game != null ? gameModule : null} tvNow={client.tvNow} receiver={false} />
        {state.status === 'reconnecting' && (
          <LangContext.Provider value={lobby.lang}>
            <Reconnecting />
          </LangContext.Provider>
        )}
      </>
    );
  }

  const busy = state.status === 'connecting' || state.status === 'reconnecting';
  return (
    <LangContext.Provider value={lang}>
      <SecondTVJoin
        code={code}
        onCode={setCode}
        busy={busy}
        error={state.status === 'error' ? state.error : null}
        onSubmit={() => {
          unlockAudio(); // the click allows sound on this screen
          client.join(code, 'display');
        }}
      />
    </LangContext.Provider>
  );
}

function SecondTVJoin({ code, onCode, busy, error, onSubmit }: { code: string; onCode(c: string): void; busy: boolean; error: ClientError | null; onSubmit(): void }) {
  const t = useT(STRINGS);
  return (
    <Centered>
      <Logo className="text-5xl" />
      <form
        className="card flex w-full max-w-xl flex-col gap-6 rounded-[2rem] p-10"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 4 && !busy) onSubmit();
        }}
      >
        <div className="flex items-center justify-center gap-3 text-3xl font-semibold tracking-tight">
          <MonitorPlay className="size-8 text-accent" /> {t.secondTv}
        </div>
        <p className="text-xl leading-snug text-white/55">{t.secondTvHelp}</p>
        <input
          value={code}
          onChange={(e) => onCode(normalizeRoomCode(e.target.value))}
          placeholder="ABCD"
          aria-label={t.roomCodeLabel}
          autoComplete="off"
          spellCheck={false}
          autoFocus
          className="field py-4 pl-[0.5em] text-center text-5xl font-semibold tracking-[0.5em] uppercase"
        />
        <button type="submit" disabled={code.length !== 4 || busy} className="btn btn-primary py-4 text-2xl">
          {busy ? <><LoaderCircle className="size-6 animate-spin" /> {t.connecting}</> : t.secondTvConnect}
        </button>
        {error && (
          <div role="alert" className="flex gap-3 text-left text-lg text-rose-200">
            <TriangleAlert className="mt-1 size-5 shrink-0 text-bad" /> {errorText(t, error)}
          </div>
        )}
      </form>
    </Centered>
  );
}

function Reconnecting() {
  const t = useT(STRINGS);
  return (
    <div className="animate-enter fixed top-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-3 rounded-full border border-accent/25 bg-zinc-900/90 px-5 py-2 text-lg">
      <span className="animate-breathe size-2.5 rounded-full bg-accent" /> {t.reconnecting}
    </div>
  );
}

function Room({ lobby, game, gameModule, tvNow, receiver }: EngineSnapshot & { tvNow(): number; receiver: boolean }) {
  useEffect(() => {
    document.documentElement.lang = lobby.lang;
  }, [lobby.lang]);

  return (
    <LangContext.Provider value={lobby.lang}>
      <ErrorBoundary>
        {gameModule ? <GameScreen lobby={lobby} game={game} gameModule={gameModule} tvNow={tvNow} /> : <Lobby lobby={lobby} />}
      </ErrorBoundary>
      {!receiver && <AudioUnlock />}
    </LangContext.Provider>
  );
}

function GameScreen({ lobby, game, gameModule, tvNow }: EngineSnapshot & { gameModule: NonNullable<EngineSnapshot['gameModule']>; tvNow(): number }) {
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
        <View state={game} lobby={lobby} tvNow={tvNow} />
      </Suspense>
      {gameModule.showJoinInfo?.(game) && (
      <div className="animate-enter fixed bottom-4 left-5 flex items-center gap-3 rounded-full border border-white/10 bg-zinc-900/75 px-5 py-2 text-lg text-white/55">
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
  // Three or more games: compact rows so the list fits the screen.
  const compact = GAMES.length > 2;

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

      <main className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden ${compact ? 'gap-6' : 'gap-8'}`}>
        <header className="animate-enter"><Logo className="text-3xl" /></header>

        <section className="animate-enter" style={{ animationDelay: '100ms' }}>
          <h2 className={`eyebrow text-base ${compact ? 'mb-3' : 'mb-4'}`}>{t.chooseGame}</h2>
          <div className={`grid grid-cols-2 ${compact ? 'gap-4' : 'gap-5'}`}>
            {GAMES.map((g) => {
              const selected = g.id === lobby.selectedGameId;
              const Icon = g.icon;
              const info = (
                <>
                  <div className={`flex flex-wrap items-baseline gap-x-4 font-semibold tracking-tight ${compact ? 'text-2xl' : 'text-3xl'}`}>
                    {g.text[lobby.lang].title}
                    {compact && <span className="flex items-center gap-1.5 text-sm font-normal tracking-normal text-white/40"><Users className="size-4" /> {t.playerRange(g.minPlayers, g.maxPlayers)}</span>}
                  </div>
                  <div className={`leading-snug text-white/55 ${compact ? 'line-clamp-2 text-base' : 'text-lg'}`}>{g.text[lobby.lang].description}</div>
                  {!compact && (
                    <div className="flex items-center gap-2 text-base text-white/40">
                      <Users className="size-5" /> {t.playerRange(g.minPlayers, g.maxPlayers)}
                    </div>
                  )}
                </>
              );
              return (
                <div
                  key={g.id}
                  className={`flex rounded-[1.75rem] border transition-all duration-500 ${compact ? 'items-center gap-4 p-4' : 'flex-col gap-3 p-7'} ${
                    selected ? 'border-accent/50 bg-accent/[0.07] shadow-[0_30px_80px_-40px_rgb(251_191_36/0.5)]' : 'border-white/[0.08] bg-white/[0.03]'
                  }`}
                >
                  <span className={`grid shrink-0 place-items-center rounded-2xl ${compact ? 'size-14' : 'size-16'} transition-colors duration-500 ${selected ? 'bg-accent text-ink' : 'bg-white/[0.06]'}`}>
                    <Icon className="size-8" strokeWidth={1.75} />
                  </span>
                  {compact ? <div className="flex min-w-0 flex-col gap-1">{info}</div> : info}
                </div>
              );
            })}
            {!compact && (
              <div className="grid place-items-center rounded-[1.75rem] border border-dashed border-white/10 p-7 text-xl text-white/30">
                {t.moreGames}
              </div>
            )}
          </div>
        </section>

        <section className="animate-enter mt-auto" style={{ animationDelay: '200ms' }}>
          <h2 className={`eyebrow text-base ${compact ? 'mb-3' : 'mb-4'}`}>{t.playersCount(connected.length)}</h2>
          <div className="flex min-h-14 flex-wrap gap-3">
            {lobby.players.map((p) => <PlayerChip key={p.id} player={p} size="lg" />)}
            {lobby.players.length === 0 && <div className="animate-breathe text-2xl text-white/45">{t.waitingForPlayers}</div>}
          </div>
          {vip && (
            <div className={`flex items-center gap-3 text-xl text-white/55 ${compact ? 'mt-3' : 'mt-5'}`}>
              <Crown className="size-6 text-accent" /> <span><b className="font-semibold text-zinc-100">{vip.name}</b> {t.vipChooses}</span>
            </div>
          )}
          {lobby.displays > 0 && (
            <div className="animate-enter mt-3 flex items-center gap-3 text-lg text-white/45">
              <MonitorPlay className="size-5" /> {t.extraScreens(lobby.displays)}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
