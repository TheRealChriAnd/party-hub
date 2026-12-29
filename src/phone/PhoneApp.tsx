import { Suspense, useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { detectLang, isLang, LANG_LABELS, LANGS, LangContext, useLang, useT, type Lang } from '../core/i18n';
import { normalizeRoomCode, sanitizeName } from '../core/ids';
import { MAX_NAME_LENGTH } from '../core/protocol';
import { STRINGS } from '../core/strings';
import { ErrorBoundary, PlayerChip } from '../core/ui';
import { GAMES, getGame } from '../games/registry';
import { GameClient, LAST_ROOM_KEY, loadSession, type ClientError } from './client';
import { getCastSnapshot, initCastSender, requestCast, subscribeCast } from './castSender';
import { allowScreenOff, keepScreenOn } from './keepAwake';

const client = new GameClient();
const NAME_KEY = 'partyhub.name';
const LANG_KEY = 'partyhub.lang';

function savedLang(): Lang {
  const saved = localStorage.getItem(LANG_KEY);
  return isLang(saved) ? saved : detectLang();
}

function errorText(t: (typeof STRINGS)[Lang], error: ClientError): string {
  if (error.code === 'roomNotFound') return t.roomNotFound(error.roomCode);
  if (error.code === 'connectFailed') return error.stage === 'server' ? t.connectFailedServer : t.connectFailedTv;
  if (error.code === 'noWebrtc') return t.noWebrtc;
  return t.reject[error.code];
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
      <div className="mx-auto flex min-h-full max-w-md flex-col p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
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
        <div className="fixed inset-x-0 top-0 flex items-center justify-between gap-2 bg-orange-500 px-4 py-2 text-sm font-bold">
          <span>{t.reconnecting}</span>
          <button className="rounded bg-black/20 px-2 py-1" onClick={() => client.leave()}>{t.leave}</button>
        </div>
      )}
      {state.notice && (
        <div className="fixed inset-x-4 bottom-6 rounded-xl bg-yellow-300 p-3 text-center font-bold text-indigo-950 shadow-xl">
          {t.notice(state.notice, game?.text[lang].title ?? '')}
        </div>
      )}
    </>
  );
}

function LangPicker({ value, onPick }: { value: Lang; onPick: (l: Lang) => void }) {
  return (
    <div className="flex justify-center gap-2">
      {LANGS.map((l) => (
        <button
          key={l}
          onClick={() => onPick(l)}
          className={`rounded-full px-3 py-1 text-sm font-bold ${l === value ? 'bg-white text-indigo-950' : 'bg-white/10'}`}
        >
          {LANG_LABELS[l]}
        </button>
      ))}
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
  const cast = useSyncExternalStore(subscribeCast, getCastSnapshot);
  const [castRoom, setCastRoom] = useState(cast.roomCode);
  if (cast.roomCode !== castRoom) {
    setCastRoom(cast.roomCode);
    if (cast.roomCode) setRoom(cast.roomCode);
  }

  useEffect(initCastSender, []);

  const busy = state.status === 'connecting';
  const valid = room.length === 4 && sanitizeName(name).length > 0;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    const clean = sanitizeName(name);
    localStorage.setItem(NAME_KEY, clean);
    keepScreenOn(); // inside the tap, so the video fallback is allowed to start
    client.join(room, clean);
  };

  return (
    <div className="flex flex-1 flex-col justify-center gap-6">
      <div className="text-center">
        <div className="text-6xl">🎉</div>
        <h1 className="mt-2 text-4xl font-black text-yellow-300">{t.appName}</h1>
        <p className="mt-1 text-white/70">{t.tagline}</p>
      </div>

      {cast.state !== 'unsupported' && (
        <div className="flex flex-col gap-2">
          <button
            onClick={requestCast}
            disabled={cast.state === 'loading'}
            className="flex items-center justify-center gap-2 rounded-2xl bg-white/15 py-3 text-lg font-bold"
          >
            📺 {cast.state === 'connected' ? t.castConnected : cast.state === 'connecting' ? t.castConnecting : t.cast}
          </button>
          {cast.error && (
            <div role="alert" className="text-center text-sm font-semibold text-red-300">
              {cast.error === 'no-receiver' ? t.castNoReceiver : t.castFailed}
            </div>
          )}
        </div>
      )}

      <form onSubmit={submit} className="flex flex-col gap-4 rounded-3xl bg-white/10 p-5">
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-white/70">{t.roomCodeLabel}</span>
          <input
            value={room}
            onChange={(e) => setRoom(normalizeRoomCode(e.target.value))}
            placeholder="ABCD"
            autoCapitalize="characters"
            autoComplete="off"
            className="rounded-xl bg-white px-4 py-3 text-center text-3xl font-black tracking-[0.4em] text-indigo-950 uppercase"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-white/70">{t.nameLabel}</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value.slice(0, MAX_NAME_LENGTH))}
            placeholder={t.namePlaceholder}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="nickname"
            onFocus={(e) => e.target.select()}
            className="rounded-xl bg-white px-4 py-3 text-2xl font-bold text-indigo-950"
          />
        </label>
        <button type="submit" disabled={!valid || busy} className="rounded-2xl bg-yellow-300 py-4 text-2xl font-black text-indigo-950 shadow-lg">
          {busy ? t.connecting : t.join}
        </button>
        {state.status === 'error' && state.error && (
          <div role="alert" className="text-center font-semibold text-red-300">{errorText(t, state.error)}</div>
        )}
      </form>

      <LangPicker value={lang} onPick={onPickLang} />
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

  if (!me) return <div className="flex flex-1 items-center justify-center text-white/70">{t.connecting}</div>;

  return (
    <div className="flex flex-1 flex-col gap-4">
      <header className="flex items-center justify-between">
        <PlayerChip player={me} />
        <div className="flex items-center gap-2 text-sm text-white/70">
          <span>{t.room} <b className="tracking-widest text-white">{lobby.roomCode}</b></span>
          <button className="rounded-lg bg-white/10 px-2 py-1 text-lg" onClick={() => setMenuOpen(!menuOpen)} aria-label={t.menu}>☰</button>
        </div>
      </header>

      {menuOpen && (
        <div className="flex flex-col gap-2 rounded-2xl bg-black/30 p-3">
          {me.isVip && game && (
            <button
              className="rounded-xl bg-red-500 py-2 font-bold"
              onClick={() => {
                if (confirm(t.endGameConfirm(game.text[lang].title))) client.send({ type: 'END_GAME' });
                setMenuOpen(false);
              }}
            >
              {t.endGame}
            </button>
          )}
          <button
            className="rounded-xl bg-white/15 py-2 font-bold"
            onClick={() => confirm(t.leaveConfirm) && client.leave()}
          >
            {t.leaveRoom}
          </button>
        </div>
      )}

      {game ? (
        <Suspense fallback={<div className="flex flex-1 items-center justify-center">{t.loading}</div>}>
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
      <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
        <div className="text-5xl">📺</div>
        <div className="text-2xl font-bold">{t.youreIn}</div>
        <div className="text-white/70">{t.watchTv(vip?.name ?? 'VIP')}</div>
        <div className="flex flex-wrap justify-center gap-2">
          {lobby.players.map((p) => <PlayerChip key={p.id} player={p} size="sm" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-3">
      <div className="text-center text-lg">{t.youAreVip}</div>
      {GAMES.map((g) => (
        <button
          key={g.id}
          onClick={() => client.send({ type: 'SELECT_GAME', gameId: g.id })}
          className={`rounded-2xl p-4 text-left ${g.id === lobby.selectedGameId ? 'bg-yellow-300 text-indigo-950' : 'bg-white/10'}`}
        >
          <div className="text-xl font-black">{g.emoji} {g.text[lang].title}</div>
          <div className="text-sm opacity-80">{g.text[lang].description}</div>
          <div className="mt-1 text-xs font-semibold opacity-70">{t.playerRange(g.minPlayers, g.maxPlayers)}</div>
        </button>
      ))}

      <div className="flex flex-col gap-2 rounded-2xl bg-black/20 p-3">
        <div className="text-sm font-semibold text-white/70">{t.language}</div>
        <LangPicker value={lobby.lang} onPick={(l) => client.send({ type: 'SET_LANG', lang: l })} />
        {lobby.players.length > 1 && (
          <>
            <div className="mt-2 text-sm text-white/70">{t.kickHint}</div>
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

      <div className="mt-auto flex flex-col gap-2">
        {selected && connected < selected.minPlayers && (
          <div className="text-center text-sm text-white/70">{t.waitingForMore(connected, selected.minPlayers)}</div>
        )}
        <button
          disabled={!selected || connected < selected.minPlayers}
          onClick={() => selected && client.send({ type: 'START_GAME', gameId: selected.id })}
          className="rounded-2xl bg-green-500 py-4 text-2xl font-black shadow-lg"
        >
          {t.start(selected?.text[lang].title ?? '')}
        </button>
      </div>
    </div>
  );
}
