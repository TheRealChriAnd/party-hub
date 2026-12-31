import { Suspense, useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Cast, Check, Crown, Download, LoaderCircle, LogOut, Maximize, Menu, Minimize, MonitorPlay, Play, ScanQrCode, Square, TriangleAlert, Tv, X } from 'lucide-react';
import { detectLang, isLang, LANG_LABELS, LANGS, LangContext, useLang, useT, type Lang } from '../core/i18n';
import { normalizeRoomCode, sanitizeName } from '../core/ids';
import { MAX_NAME_LENGTH } from '../core/protocol';
import { secondTvUrl } from '../core/urls';
import { STRINGS } from '../core/strings';
import { ErrorBoundary, Logo, PlayerChip } from '../core/ui';
import { GAMES, getGame } from '../games/registry';
import { errorText, GameClient, LAST_ROOM_KEY, loadSession } from './client';
import { castWatch, getCastSnapshot, initCastSender, requestCast, subscribeCast } from './castSender';
import { allowScreenOff, keepScreenOn } from './keepAwake';
import { QrScanner } from './QrScanner';
import { reloadForNewBuild } from './freshBuild';
import { requestLocalNetworkAccess } from './localNetwork';
import { canFullscreen, canInstall, enterFullscreen, installApp, isFullscreen, subscribeDisplay, toggleFullscreen } from './fullscreen';

const client = new GameClient();
const NAME_KEY = 'partyhub.name';
const LANG_KEY = 'partyhub.lang';

function savedLang(): Lang {
  const saved = localStorage.getItem(LANG_KEY);
  return isLang(saved) ? saved : detectLang();
}


export function PhoneApp() {
  const state = useSyncExternalStore(client.subscribe, client.getState);
  const [ownLang, setOwnLang] = useState(savedLang);
  // Inside a room everyone follows the room's language; before that, the phone's own.
  const lang = state.lobby?.lang ?? ownLang;

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  // Rejoin automatically after a refresh (same tab) unless the QR code points to a different room.
  useEffect(() => {
    const urlRoom = normalizeRoomCode(new URLSearchParams(location.search).get('room') ?? '');
    const saved = loadSession();
    if (saved && (!urlRoom || urlRoom === saved.roomCode)) client.join(saved.roomCode, saved.name);
  }, []);

  const playing = state.status === 'connecting' || state.status === 'connected' || state.status === 'reconnecting';
  useEffect(() => {
    if (playing) keepScreenOn();
    else allowScreenOff();
  }, [playing]);

  const inRoom = state.lobby && state.playerId && (state.status === 'connected' || state.status === 'reconnecting');
  const pickLang = (l: Lang) => {
    localStorage.setItem(LANG_KEY, l);
    setOwnLang(l);
  };

  return (
    <LangContext.Provider value={lang}>
      <div className="mx-auto flex min-h-full max-w-md flex-col px-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <ErrorBoundary>{inRoom ? <Room /> : <JoinScreen onPickLang={pickLang} />}</ErrorBoundary>
        <StatusBanners />
      </div>
    </LangContext.Provider>
  );
}

function StatusBanners() {
  const t = useT(STRINGS);
  const lang = useLang();
  const state = useSyncExternalStore(client.subscribe, client.getState);
  const game = getGame(state.lobby?.selectedGameId);
  return (
    <>
      {state.status === 'reconnecting' && (
        <div className="animate-enter fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-accent/25 bg-zinc-900/90 py-2 pr-2 pl-4 text-sm shadow-2xl backdrop-blur-xl">
          <span className="animate-breathe size-2 shrink-0 rounded-full bg-accent" />
          <span className="flex-1">{t.reconnecting}</span>
          <button className="btn btn-secondary px-3 py-1.5 text-sm" onClick={() => client.leave()}>{t.leave}</button>
        </div>
      )}
      {state.notice && (
        <div
          key={state.notice.code}
          role="status"
          className="animate-enter fixed inset-x-4 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-20 mx-auto max-w-md rounded-2xl bg-zinc-100 p-3.5 text-center font-medium text-ink shadow-2xl"
        >
          {t.notice(state.notice, game?.text[lang].title ?? '')}
        </div>
      )}
    </>
  );
}

function LangPicker({ value, onPick }: { value: Lang; onPick: (l: Lang) => void }) {
  return (
    <div className="inline-flex rounded-full border border-white/10 bg-white/[0.04] p-1">
      {LANGS.map((l) => (
        <button
          key={l}
          onClick={() => onPick(l)}
          aria-pressed={l === value}
          className={`rounded-full px-4 py-1.5 text-sm font-medium transition-all duration-300 ${l === value ? 'bg-zinc-100 text-ink shadow' : 'text-white/55 hover:text-white'}`}
        >
          {LANG_LABELS[l]}
        </button>
      ))}
    </div>
  );
}

function Alert({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="animate-enter flex gap-2.5 rounded-xl border border-bad/25 bg-bad/[0.08] p-3 text-sm leading-relaxed text-rose-200">
      <TriangleAlert className="mt-0.5 size-4 shrink-0 text-bad" />
      <span>{children}</span>
    </div>
  );
}

function JoinScreen({ onPickLang }: { onPickLang: (l: Lang) => void }) {
  const t = useT(STRINGS);
  const lang = useLang();
  const state = useSyncExternalStore(client.subscribe, client.getState);
  const [room, setRoom] = useState(() =>
    normalizeRoomCode(
      getCastSnapshot().roomCode ?? new URLSearchParams(location.search).get('room') ?? sessionStorage.getItem(LAST_ROOM_KEY) ?? '',
    ),
  );
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) ?? '');
  const [askingLna, setAskingLna] = useState(false);
  const [scanning, setScanning] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);
  const onScanned = useCallback((code: string) => {
    setRoom(code);
    setScanning(false);
    if (!nameInput.current?.value.trim()) nameInput.current?.focus();
  }, []);
  const closeScanner = useCallback(() => setScanning(false), []);
  const cast = useSyncExternalStore(subscribeCast, getCastSnapshot);
  const [castRoom, setCastRoom] = useState(cast.roomCode);
  if (cast.roomCode !== castRoom) {
    setCastRoom(cast.roomCode);
    if (cast.roomCode) setRoom(cast.roomCode);
  }

  useEffect(initCastSender, []);

  const busy = state.status === 'connecting';
  const installable = useSyncExternalStore(subscribeDisplay, canInstall);
  const valid = room.length === 4 && sanitizeName(name).length > 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    const clean = sanitizeName(name);
    localStorage.setItem(NAME_KEY, clean);
    keepScreenOn(); // inside the tap, so the video fallback is allowed to start
    enterFullscreen(); // also needs the tap
    client.join(room, clean);
    // Casting to a TV with its own (empty) room and joining a friend's code: that TV becomes a second screen.
    castWatch(room);
    // Runs alongside the join; once allowed, reconnect at once instead of waiting for the failed attempt to time out.
    void requestLocalNetworkAccess(() => setAskingLna(true)).then((result) => {
      setAskingLna(false);
      if (result === 'granted') client.retryNow();
    });
  };

  return (
    <div className="flex flex-1 flex-col justify-center gap-8 py-4">
      <header className="animate-enter flex flex-col items-center gap-3 text-center">
        <Logo className="text-3xl" />
        <p className="max-w-xs text-[0.95rem] text-white/55">{t.tagline}</p>
      </header>

      <form onSubmit={submit} className="card animate-enter flex flex-col gap-5 p-5" style={{ animationDelay: '80ms' }}>
        <label className="flex flex-col gap-2">
          <span className="eyebrow">{t.roomCodeLabel}</span>
          <div className="flex gap-2">
            <input
              value={room}
              onChange={(e) => setRoom(normalizeRoomCode(e.target.value))}
              placeholder="ABCD"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              className="field min-w-0 flex-1 py-3.5 pl-[0.5em] text-center text-3xl font-semibold tracking-[0.5em] uppercase"
            />
            <button type="button" onClick={() => setScanning(true)} aria-label={t.scanQr} title={t.scanQr} className="btn btn-secondary aspect-square shrink-0 p-0 px-4">
              <ScanQrCode className="size-7" />
            </button>
          </div>
        </label>
        <label className="flex flex-col gap-2">
          <span className="eyebrow">{t.nameLabel}</span>
          <input
            ref={nameInput}
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, MAX_NAME_LENGTH))}
            placeholder={t.namePlaceholder}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="nickname"
            onFocus={(e) => e.target.select()}
            className="field px-4 py-3.5 text-xl font-medium"
          />
        </label>
        <button type="submit" disabled={!valid || busy} className="btn btn-primary w-full py-4 text-lg">
          {busy ? <><LoaderCircle className="size-5 animate-spin" /> {t.connecting}</> : <>{t.join} <ArrowRight className="size-5" /></>}
        </button>
        {askingLna && <p className="animate-enter text-center text-sm leading-relaxed text-accent-soft">{t.lnaAsking}</p>}
        {state.status === 'error' && state.error && <Alert>{errorText(t, state.error)}</Alert>}
      </form>

      {cast.state !== 'unsupported' && (
        <div className="animate-enter flex flex-col gap-3" style={{ animationDelay: '160ms' }}>
          <button onClick={requestCast} disabled={cast.state === 'loading'} className="btn btn-secondary w-full py-3.5">
            {cast.state === 'connected' ? <Check className="size-5 text-good" /> : cast.state === 'connecting' ? <LoaderCircle className="size-5 animate-spin" /> : <Cast className="size-5" />}
            {cast.state === 'connected' ? t.castConnected : cast.state === 'connecting' ? t.castConnecting : t.cast}
          </button>
          {cast.state === 'connected' && <p className="text-center text-sm leading-relaxed text-white/50">{t.castSecondHint}</p>}
          {cast.error && <Alert>{cast.error === 'no-receiver' ? t.castNoReceiver : t.castFailed}</Alert>}
        </div>
      )}

      <div className="animate-enter flex flex-col items-center gap-4" style={{ animationDelay: '240ms' }}>
        {installable && (
          <button onClick={() => void installApp()} className="inline-flex items-center gap-2 text-sm font-medium text-white/55 transition-colors hover:text-zinc-100">
            <Download className="size-4" /> {t.installApp}
          </button>
        )}
        <a href={secondTvUrl(room)} className="inline-flex items-center gap-2 text-sm font-medium text-white/55 transition-colors hover:text-zinc-100">
          <MonitorPlay className="size-4" /> {t.secondTvLink}
        </a>
        <LangPicker value={lang} onPick={onPickLang} />
      </div>
      {scanning && <QrScanner onRoom={onScanned} onClose={closeScanner} />}
    </div>
  );
}

function Room() {
  const t = useT(STRINGS);
  const lang = useLang();
  const state = useSyncExternalStore(client.subscribe, client.getState);
  const lobby = state.lobby!;
  const me = lobby.players.find((p) => p.id === state.playerId);
  const game = getGame(lobby.activeGameId);
  const [menuOpen, setMenuOpen] = useState(false);
  const fullscreen = useSyncExternalStore(subscribeDisplay, isFullscreen);
  // The TV runs a game this build doesn't have: this phone has an old version cached.
  const outdated = !!lobby.activeGameId && !game;
  useEffect(() => {
    if (outdated) reloadForNewBuild();
  }, [outdated]);

  if (outdated) return <div className="flex flex-1 items-center justify-center gap-2 text-white/55"><LoaderCircle className="size-5 animate-spin" /> {t.updating}</div>;
  if (!me) return <div className="flex flex-1 items-center justify-center text-white/55">{t.connecting}</div>;

  return (
    <div className="flex flex-1 flex-col gap-5">
      <header className="flex items-center justify-between gap-3">
        <PlayerChip player={me} />
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-white/10 px-3 py-1.5 text-xs font-medium text-white/55">
            {t.room} <b className="ml-1 font-semibold tracking-[0.2em] text-zinc-100">{lobby.roomCode}</b>
          </span>
          <button
            className="btn btn-secondary size-9 rounded-full"
            onClick={() => setMenuOpen(!menuOpen)}
            aria-label={t.menu}
            aria-expanded={menuOpen}
          >
            {menuOpen ? <X className="size-4" /> : <Menu className="size-4" />}
          </button>
        </div>
      </header>

      {menuOpen && (
        <div className="card animate-enter flex flex-col gap-1 p-1.5">
          {me.isVip && game && (
            <button
              className="flex items-center gap-3 rounded-xl px-3 py-3 text-left font-medium text-rose-300 transition-colors hover:bg-white/5"
              onClick={() => {
                if (confirm(t.endGameConfirm(game.text[lang].title))) client.send({ type: 'END_GAME' });
                setMenuOpen(false);
              }}
            >
              <Square className="size-4" /> {t.endGame}
            </button>
          )}
          {canFullscreen() && (
            <button
              className="flex items-center gap-3 rounded-xl px-3 py-3 text-left font-medium transition-colors hover:bg-white/5"
              onClick={() => {
                toggleFullscreen();
                setMenuOpen(false);
              }}
            >
              {fullscreen ? <Minimize className="size-4 text-white/60" /> : <Maximize className="size-4 text-white/60" />}
              {fullscreen ? t.exitFullscreen : t.fullscreen}
            </button>
          )}
          <button
            className="flex items-center gap-3 rounded-xl px-3 py-3 text-left font-medium transition-colors hover:bg-white/5"
            onClick={() => confirm(t.leaveConfirm) && client.leave()}
          >
            <LogOut className="size-4 text-white/60" /> {t.leaveRoom}
          </button>
        </div>
      )}

      {game ? (
        <Suspense fallback={<div className="flex flex-1 items-center justify-center text-white/55">{t.loading}</div>}>
          <div className="flex flex-1 flex-col">
            {state.game != null && (
              <game.PhoneView
                state={state.game}
                privateState={state.privateData ?? null}
                lobby={lobby}
                me={me}
                sendAction={client.sendAction}
                tvNow={client.tvNow}
              />
            )}
          </div>
        </Suspense>
      ) : (
        <LobbyMenu />
      )}
    </div>
  );
}

function LobbyMenu() {
  const t = useT(STRINGS);
  const lang = useLang();
  const state = useSyncExternalStore(client.subscribe, client.getState);
  const lobby = state.lobby!;
  const me = lobby.players.find((p) => p.id === state.playerId)!;
  const vip = lobby.players.find((p) => p.isVip);
  const selected = getGame(lobby.selectedGameId);
  const connected = lobby.players.filter((p) => p.connected).length;

  if (!me.isVip) {
    return (
      <div className="animate-enter flex flex-1 flex-col items-center justify-center gap-5 text-center">
        <div className="grid size-20 place-items-center rounded-full border border-white/10 bg-white/[0.04]">
          <Tv className="animate-breathe size-8 text-accent" strokeWidth={1.75} />
        </div>
        <div className="text-3xl font-semibold tracking-tight">{t.youreIn}</div>
        <div className="text-white/55">{t.watchTv(vip?.name ?? 'VIP')}</div>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {lobby.players.map((p) => <PlayerChip key={p.id} player={p} size="sm" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="animate-enter flex flex-1 flex-col gap-4">
      <div className="flex items-center gap-2 text-sm font-medium text-white/60">
        <Crown className="size-4 text-accent" /> {t.youAreVip}
      </div>
      {GAMES.map((g) => {
        const active = g.id === lobby.selectedGameId;
        const Icon = g.icon;
        return (
          <button
            key={g.id}
            onClick={() => client.send({ type: 'SELECT_GAME', gameId: g.id })}
            aria-pressed={active}
            className={`flex items-start gap-4 rounded-2xl border p-4 text-left transition-all duration-300 ${
              active ? 'border-accent/50 bg-accent/[0.07]' : 'border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06]'
            }`}
          >
            <span className={`grid size-11 shrink-0 place-items-center rounded-xl transition-colors duration-300 ${active ? 'bg-accent text-ink' : 'bg-white/[0.06] text-white/80'}`}>
              <Icon className="size-5" />
            </span>
            <span className="flex flex-col gap-1">
              <span className="text-lg font-semibold tracking-tight">{g.text[lang].title}</span>
              <span className="text-sm leading-snug text-white/55">{g.text[lang].description}</span>
              <span className="text-xs font-medium text-white/40">{t.playerRange(g.minPlayers, g.maxPlayers)}</span>
            </span>
          </button>
        );
      })}

      <div className="card flex flex-col gap-3 p-4">
        <div className="eyebrow">{t.language}</div>
        <div><LangPicker value={lobby.lang} onPick={(l) => client.send({ type: 'SET_LANG', lang: l })} /></div>
        {lobby.players.length > 1 && (
          <>
            <div className="mt-2 text-sm text-white/55">{t.kickHint}</div>
            <div className="flex flex-wrap gap-2">
              {lobby.players.filter((p) => p.id !== me.id).map((p) => (
                <PlayerChip
                  key={p.id}
                  player={p}
                  size="sm"
                  onClick={() => confirm(t.kickConfirm(p.name)) && client.send({ type: 'KICK_PLAYER', playerId: p.id })}
                />
              ))}
            </div>
          </>
        )}
      </div>

      <div className="mt-auto flex flex-col gap-2 pt-2">
        {selected && connected < selected.minPlayers && (
          <div className="text-center text-sm text-white/55">{t.waitingForMore(connected, selected.minPlayers)}</div>
        )}
        <button
          disabled={!selected || connected < selected.minPlayers}
          onClick={() => selected && client.send({ type: 'START_GAME', gameId: selected.id })}
          className="btn btn-primary w-full py-4 text-lg"
        >
          <Play className="size-5 fill-current" /> {t.start(selected?.text[lang].title ?? '')}
        </button>
      </div>
    </div>
  );
}
