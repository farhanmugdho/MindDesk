import { byId } from '../dom';
import { load, save } from '../storage';

interface PlaybackEvent {
  data?: {
    playingURI?: string;
    isPaused?: boolean;
    isBuffering?: boolean;
    duration?: number;
    position?: number;
  };
}

interface EmbedController {
  loadEntity(uriOrUrl: string, preferVideo?: boolean, startAt?: number): void;
  loadUri(uri: string, preferVideo?: boolean, startAt?: number, theme?: string): void;
  play(): void;
  pause(): void;
  resume(): void;
  togglePlay(): void;
  restart(): void;
  seek(seconds: number): void;
  destroy(): void;
  addListener(event: string, cb: (e: PlaybackEvent) => void): void;
  removeListener(event: string, cb: (e: PlaybackEvent) => void): void;
}

interface IFrameAPI {
  createController(
    element: HTMLElement,
    options: { uri?: string; url?: string; width?: string | number; height?: string | number },
    callback: (controller: EmbedController) => void,
  ): void;
}

interface YtTrack {
  id: string;
  title: string;
  channel: string;
  duration: string;
  thumb: string;
}

interface YTPlayer {
  loadVideoById(videoId: string): void;
  cueVideoById(videoId: string): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState?(): number;
  getVideoData?(): { video_id?: string } | undefined;
  destroy(): void;
}

interface YTStateEvent {
  data: number;
  target: YTPlayer;
}

interface YTNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      width?: string | number;
      height?: string | number;
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: () => void;
        onStateChange?: (e: YTStateEvent) => void;
        onError?: (e: YTStateEvent) => void;
        onAutoplayBlocked?: () => void;
      };
    },
  ) => YTPlayer;
  PlayerState: { ENDED: number; PLAYING: number; PAUSED: number; BUFFERING: number; CUED: number };
}

type EmbedItem = { kind: 'spotify'; url: string } | { kind: 'youtube'; track: YtTrack };

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: IFrameAPI) => void;
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const URL_RE =
  /^(?:https?:\/\/)?(?:open\.)?spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]+)/i;
const URI_RE = /^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]+)$/i;
const MAX_QUEUE = 30;
const TRACK_STORE_KEY = 'musicTracks';
const TRACK_INDEX_KEY = 'musicIndex';
const MUSIC_KIND_KEY = 'musicKind';
const STARTER_STORE_KEY = 'starterTracks';
const PLAYER_OPEN_KEY = 'miniPlayerOpen';
const STARTER_MAX_AGE = 12 * 3600 * 1000;
const STARTER_QUERY = 'chill lofi songs';
// YouTube reports multi-day pseudo-durations for live streams (e.g. 3203:14:33).
const LIVE_MS = 48 * 3600 * 1000;
const LIVE_TITLE_RE = /\bradio\b|24\/7|livestream|live\s+stream/i;
// Always-available starter mix so the very first Play tap can start music
// synchronously, without waiting for a network request.
const FALLBACK_STARTER_TRACKS: YtTrack[] = [
  {
    id: 'vuE9mhrPdos',
    title: 'Softwood Soul - Vintage Lofi Grooves to Ease Your Day',
    channel: 'Velvet Vibes',
    duration: '',
    thumb: 'https://i.ytimg.com/vi/vuE9mhrPdos/mqdefault.jpg',
  },
  {
    id: 'BYTxPFj44uo',
    title: 'Why the rush? - lo-fi beats for work/study / cat jazz',
    channel: 'chill chill journal',
    duration: '',
    thumb: 'https://i.ytimg.com/vi/BYTxPFj44uo/mqdefault.jpg',
  },
  {
    id: '1N8hOpMqvYs',
    title: 'Lofi Rain Chill Beats for Sleep, Study & Relax (1 Hour)',
    channel: 'Zyra Music',
    duration: '',
    thumb: 'https://i.ytimg.com/vi/1N8hOpMqvYs/mqdefault.jpg',
  },
];

function isLiveDuration(ms: number): boolean {
  return ms >= LIVE_MS;
}

function loadStarterCache(): { tracks: YtTrack[]; fresh: boolean } {
  const stored = load<unknown>(STARTER_STORE_KEY, null);
  if (stored && typeof stored === 'object') {
    const o = stored as { at?: unknown; tracks?: unknown };
    if (typeof o.at === 'number' && Date.now() - o.at < STARTER_MAX_AGE && Array.isArray(o.tracks)) {
      const tracks: YtTrack[] = [];
      for (const raw of o.tracks) {
        const track = normalizeTrack(raw);
        if (track && !LIVE_TITLE_RE.test(track.title) && !tracks.some((t) => t.id === track.id)) tracks.push(track);
      }
      if (tracks.length > 0) return { tracks: tracks.slice(0, MAX_QUEUE), fresh: true };
    }
  }
  return { tracks: FALLBACK_STARTER_TRACKS.map((t) => ({ ...t })), fresh: false };
}

function normalizeTrack(raw: unknown): YtTrack | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== 'string' || !/^[A-Za-z0-9_-]{11}$/.test(o.id)) return null;
  if (typeof o.title !== 'string' || !o.title.trim()) return null;
  const thumb = typeof o.thumb === 'string' && /^https?:\/\//i.test(o.thumb) ? o.thumb : '';
  return {
    id: o.id,
    title: o.title.trim(),
    channel: typeof o.channel === 'string' ? o.channel.trim() : '',
    duration: typeof o.duration === 'string' ? o.duration.trim() : '',
    thumb: thumb || `https://i.ytimg.com/vi/${o.id}/mqdefault.jpg`,
  };
}

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SCOPES = 'user-read-playback-state user-modify-playback-state user-read-currently-playing';
const PKCE_KEY = 'spotifyPkce';
const SETUP_HINT =
  'Pause, skip and seek control your active Spotify app. Spotify Premium is required for playback control, and Spotify also requires Premium on the developer app owner account for Web API access. Keep MindDesk open in a tab while you listen.';

/** Bar heights (%) for the waveform, matching the static mini-player design. */
const WAVE = [
  34, 58, 42, 66, 50, 74, 40, 62, 48, 80, 56, 44, 70, 52, 86, 60, 46, 74, 54, 92, 66, 50, 82, 58, 44,
  72, 96, 62, 48, 78, 56, 88, 52, 68, 42, 76, 60, 90, 54, 70, 46, 82, 64, 50, 74, 58, 86, 44,
];

type BarMode = 'connect' | 'idle' | 'live' | 'embed';
type RepeatMode = 'off' | 'context' | 'track';
type QueueRepeat = 'off' | 'all' | 'one';

function parseQueueRepeat(raw: unknown): QueueRepeat {
  if (raw === true || raw === 'all' || raw === 'context') return 'all';
  if (raw === 'one' || raw === 'track') return 'one';
  return 'off';
}

function normalizeTitle(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\([^)]*\)|\[[^\]]*\]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/** Turn YouTube Music's "Song  Artist & Singer" subtitle into a clean artist name. */
function cleanArtistName(raw: string): string {
  // YouTube Music sends "Song • Artist & Singer" or "Video • Artist • 11M views".
  // Split on those separators, but leave a plain channel name like "Artist A" intact.
  const parts = raw
    .split(/[\u0000-\u001f\u007f\u2022\u00b7|]/)
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  let value = parts[0] || '';
  if (/^(?:song|video|episode|album|single|podcast|artist)$/i.test(value) && parts[1]) value = parts[1];
  value = value.replace(/\s+-\s+topic$/i, '').trim();
  if (value.length > 80 || /\bviews?$/i.test(value)) return '';
  return value;
}

interface StoredAuth {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  clientId: string;
  scope: string;
}

interface PendingAuth {
  verifier: string;
  state: string;
  redirectUri: string;
  clientId: string;
  returnHash: string;
}

interface RefreshResult {
  token: string | null;
  invalid: boolean;
}

interface LiveState {
  key: string;
  title: string;
  artist: string;
  art: string;
  url: string;
  duration: number;
  progress: number;
  polledAt: number;
  isPlaying: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  device: string;
  deviceType: string;
}

interface SpotifyImage {
  url?: string;
  width?: number | null;
  height?: number | null;
}

interface SpotifyArtist {
  name?: string;
}

interface SpotifyItem {
  id?: string;
  uri?: string;
  type?: string;
  name?: string;
  duration_ms?: number;
  is_local?: boolean;
  artists?: SpotifyArtist[];
  album?: { name?: string; images?: SpotifyImage[] };
  show?: { name?: string; images?: SpotifyImage[] };
  images?: SpotifyImage[];
  external_urls?: { spotify?: string };
}

interface SpotifyPlayerResponse {
  device?: { name?: string; type?: string; volume_percent?: number | null } | null;
  shuffle_state?: boolean | null;
  repeat_state?: string | null;
  progress_ms?: number | null;
  is_playing?: boolean;
  currently_playing_type?: string;
  item?: SpotifyItem | null;
}

class AuthMissingError extends Error {}

function normalizeSpotifyUrl(input: string): string | null {
  const value = input.trim();
  const uri = value.match(URI_RE);
  if (uri) return `https://open.spotify.com/${uri[1].toLowerCase()}/${uri[2]}`;
  const m = value.match(URL_RE);
  if (!m) return null;
  return `https://open.spotify.com/${m[1].toLowerCase()}/${m[2]}`;
}

interface TrackMeta {
  title: string;
  artist: string;
  art: string;
}

const metaCache = new Map<string, TrackMeta>();

async function fetchMetaFromApi(url: string): Promise<TrackMeta | null> {
  try {
    const r = await fetch(`/api/spotify.php?url=${encodeURIComponent(url)}`);
    if (!r.ok) return null;
    const d = (await r.json()) as { title?: unknown; artist?: unknown; art?: unknown };
    if (typeof d.title !== 'string' || !d.title.trim()) return null;
    return {
      title: d.title.trim(),
      artist: typeof d.artist === 'string' ? d.artist.trim() : '',
      art: typeof d.art === 'string' ? d.art.trim() : '',
    };
  } catch {
    return null;
  }
}

async function fetchMetaFromOembed(url: string): Promise<TrackMeta | null> {
  try {
    const r = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`);
    if (!r.ok) return null;
    const d = (await r.json()) as { title?: unknown; thumbnail_url?: unknown };
    if (typeof d.title !== 'string' || !d.title.trim()) return null;
    return {
      title: d.title.trim(),
      artist: '',
      art: typeof d.thumbnail_url === 'string' ? d.thumbnail_url.trim() : '',
    };
  } catch {
    return null;
  }
}

async function fetchMeta(url: string): Promise<TrackMeta | null> {
  const cached = metaCache.get(url);
  if (cached) return cached;
  const meta = (await fetchMetaFromApi(url)) ?? (await fetchMetaFromOembed(url));
  if (meta) metaCache.set(url, meta);
  return meta;
}

function kindOf(url: string): string {
  return url.match(/\/(track|album|playlist|artist|episode|show)\//)?.[1] ?? '';
}

function kindLabel(url: string): string {
  switch (kindOf(url)) {
    case 'playlist':
      return 'Playlist';
    case 'album':
      return 'Album';
    case 'artist':
      return 'Artist';
    case 'show':
      return 'Podcast';
    case 'episode':
      return 'Episode';
    default:
      return '';
  }
}

function pickImage(images?: SpotifyImage[]): string {
  if (!Array.isArray(images)) return '';
  const valid = images.filter((im): im is { url: string; width?: number | null } => typeof im?.url === 'string' && im.url.length > 0);
  if (valid.length === 0) return '';
  const sorted = [...valid].sort((a, b) => (a.width ?? 0) - (b.width ?? 0));
  return (sorted.find((im) => (im.width ?? 0) >= 160 && (im.width ?? 0) <= 640) ?? sorted[sorted.length - 1]).url;
}

function loadAuth(): StoredAuth | null {
  const raw = load<unknown>('spotifyAuth', null);
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.accessToken !== 'string' || typeof r.refreshToken !== 'string' || typeof r.expiresAt !== 'number') return null;
  return {
    accessToken: r.accessToken,
    refreshToken: r.refreshToken,
    expiresAt: r.expiresAt,
    clientId: typeof r.clientId === 'string' ? r.clientId : '',
    scope: typeof r.scope === 'string' ? r.scope : '',
  };
}

function loadPending(): PendingAuth | null {
  try {
    const raw = sessionStorage.getItem(PKCE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Record<string, unknown>;
    if (typeof p.verifier !== 'string' || typeof p.state !== 'string' || typeof p.redirectUri !== 'string') return null;
    return {
      verifier: p.verifier,
      state: p.state,
      redirectUri: p.redirectUri,
      clientId: typeof p.clientId === 'string' ? p.clientId : '',
      returnHash: typeof p.returnHash === 'string' ? p.returnHash : '',
    };
  } catch {
    return null;
  }
}

function clearPending(): void {
  try {
    sessionStorage.removeItem(PKCE_KEY);
  } catch {
    // ignore storage failures
  }
}

function randomString(length: number): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) out += chars[bytes[i] % chars.length];
  return out;
}

async function sha256Base64Url(input: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input)));
  let binary = '';
  digest.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

let apiPromise: Promise<IFrameAPI> | null = null;

function loadIframeApi(): Promise<IFrameAPI> {
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<IFrameAPI>((resolve, reject) => {
    window.onSpotifyIframeApiReady = (api) => resolve(api);
    const script = document.createElement('script');
    script.src = 'https://open.spotify.com/embed/iframe-api/v1';
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error('Spotify embed API failed to load'));
    };
    document.body.append(script);
  });
  return apiPromise;
}

let ytApiPromise: Promise<YTNamespace> | null = null;

function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;
  ytApiPromise = new Promise<YTNamespace>((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => {
      if (window.YT?.Player) resolve(window.YT);
      else {
        ytApiPromise = null;
        reject(new Error('YouTube player API unavailable'));
      }
    };
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
    if (existing) return;
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => {
      ytApiPromise = null;
      reject(new Error('YouTube player API failed to load'));
    };
    document.body.append(script);
  });
  return ytApiPromise;
}

export function initSpotify(): void {
  const bar = byId('miniPlayer');
  const body = document.body;
  const wave = byId('mpWave');
  const seek = byId<HTMLInputElement>('mpSeek');
  const curTime = byId('mpCur');
  const durTime = byId('mpDur');
  const playBtn = byId<HTMLButtonElement>('mpPlay');
  const prevBtn = byId<HTMLButtonElement>('mpPrev');
  const nextBtn = byId<HTMLButtonElement>('mpNext');
  const shuffleBtn = byId<HTMLButtonElement>('mpShuffle');
  const repeatBtn = byId<HTMLButtonElement>('mpRepeat');
  const nowTitle = byId('mpTitle');
  const nowArtist = byId('mpArtist');
  const nowArt = byId<HTMLImageElement>('mpArt');
  const deviceEl = byId('mpDevice');
  const connectBtn = byId<HTMLButtonElement>('mpConnect');
  const closeBtn = byId<HTMLButtonElement>('mpClose');
  const statusEl = byId('mpStatus');

  const spLive = byId('spLive');
  const spLiveTitle = byId('spLiveTitle');
  const spLiveText = byId('spLiveText');
  const spLiveBtn = byId<HTMLButtonElement>('spLiveBtn');
  const spSetup = byId<HTMLDetailsElement>('spSetup');
  const spRedirect = byId('spRedirect');
  const spCopyUri = byId<HTMLButtonElement>('spCopyUri');
  const spClientId = byId<HTMLInputElement>('spClientId');
  const spConnect = byId<HTMLButtonElement>('spConnect');
  const spSetupHint = byId('spSetupHint');
  const spMsg = byId('spMsg');
  const sfBtn = byId<HTMLButtonElement>('sfBtn');
  const sfHint = byId('sfHint');
  const su = byId<HTMLInputElement>('su');

  wave.replaceChildren(
    ...WAVE.map((h, i) => {
      const barEl = document.createElement('i');
      barEl.style.setProperty('--h', `${h}%`);
      barEl.style.animationDuration = `${700 + ((i * 53) % 600)}ms`;
      barEl.style.animationDelay = `-${(i * 173) % 900}ms`;
      return barEl;
    }),
  );

  // --- Account connection (Authorization Code + PKCE, no server secret needed) ---
  const storedClient = load<unknown>('spotifyClientId', '');
  let clientId = typeof storedClient === 'string' ? storedClient.trim() : '';
  let auth: StoredAuth | null = loadAuth();
  if (auth?.clientId) {
    clientId = auth.clientId;
    save('spotifyClientId', clientId);
  }

  // --- Bar state ---
  let statusMsg = '';
  let statusSticky = false;
  let statusTimer = 0;
  let dragging = false;
  const storedPlayerOpen = load<unknown>(PLAYER_OPEN_KEY, null);
  let playerOpen = storedPlayerOpen === true;

  // Live (Spotify account) playback state
  let live: LiveState | null = null;
  let liveLoaded = false;
  let liveBlocked = false;
  let liveFail = 0;
  let liveBackoff = 0;
  let polling = false;
  let pollTimer = 0;
  let pollAgain = false;
  let refreshing: Promise<RefreshResult> | null = null;
  let endPinged = false;

  // In-page embed fallback state (Spotify embed links + YouTube free search results)
  const queue: EmbedItem[] = [];
  const storedQueue = load<unknown>('spotifyQueue', []);
  if (Array.isArray(storedQueue)) {
    for (const value of storedQueue) {
      if (typeof value !== 'string') continue;
      const url = normalizeSpotifyUrl(value);
      if (url && !queue.some((it) => it.kind === 'spotify' && it.url === url)) queue.push({ kind: 'spotify', url });
    }
    while (queue.length > MAX_QUEUE) queue.shift();
  }
  const storedSaved = load<unknown>('spotify', '');
  const savedEmbedUrl = typeof storedSaved === 'string' ? normalizeSpotifyUrl(storedSaved) : null;

  let index = -1;
  let embedLoaded = false;
  let controllerUrl = '';
  let controller: EmbedController | null = null;
  let creating: Promise<EmbedController> | null = null;
  let ytPlayer: YTPlayer | null = null;
  let ytCreating: Promise<YTPlayer> | null = null;
  let ytCuedId = '';
  let ytErrorGuard = '';
  let autoSkips = 0;
  let ytWantPlay = false;
  let ytStartingAt = 0;
  // ytArmed becomes true only once the currently requested video has actually
  // started (BUFFERING/PLAYING). It keeps a stale ENDED state from the previous
  // video from skipping past the newly loaded track while it is still loading.
  let ytArmed = false;
  let ytEndHandled = false;
  let ytEndSeenAt = 0;
  const ytFailed = new Set<string>();
  let duration = 0;
  let position = 0;
  let embedPosAt = performance.now();
  let paused = true;
  // True only when the user pressed Pause / closed the player, so the end-of-song
  // safety net never advances a track the user intentionally paused near the end.
  let userPaused = false;
  let endHandled = false;
  let shuffle = load<boolean>('spotifyShuffle', false) === true;
  let repeat: QueueRepeat = parseQueueRepeat(load<unknown>('spotifyRepeat', 'off'));
  let nowKey = '';
  let nowSeq = 0;
  let embedNow = { title: 'Spotify', artist: '', art: '' };
  const domNow = { title: '\u0000', artist: '\u0000', art: '\u0000' };
  let searchResults: YtTrack[] = [];
  let searchSeq = 0;
  let starterLoading = false;
  let starterToken = 0;
  const initialStarter = loadStarterCache();
  let starterTracks: YtTrack[] = initialStarter.tracks;
  const starterCacheFresh = initialStarter.fresh;
  let starterPrefetching = false;
  let radioTask: { key: string; promise: Promise<number>; done: boolean } | null = null;
  let radioLoading = false;
  let queueGeneration = 0;
  // Bumped whenever the user picks/starts something, so a slow background
  // request can never move playback after the user has taken over.
  let advanceSeq = 0;

  const TOKEN_RE = /\/me\/player(?:\/|$)/;

  function redirectUri(): string {
    // Keep the OAuth callback on the clean app root. If the page was opened via
    // /index.html, using location.pathname verbatim would send Spotify a
    // different redirect_uri than the root URL users register in the dashboard.
    const path = location.pathname.replace(/\/index\.html?$/i, '/');
    return `${location.origin}${path}`;
  }

  function computedMode(): BarMode {
    if (auth && live) return 'live';
    if (embedLoaded) return 'embed';
    return auth ? 'idle' : 'connect';
  }

  function fmt(ms: number): string {
    const total = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
  }

  function setStatus(msg: string, sticky = false, ms = 8000): void {
    window.clearTimeout(statusTimer);
    statusTimer = 0;
    statusMsg = msg;
    statusSticky = sticky && msg !== '';
    if (msg && !sticky) {
      statusTimer = window.setTimeout(() => {
        statusTimer = 0;
        statusMsg = '';
        render();
      }, ms);
    }
    render();
  }

  function setSticky(msg: string): void {
    if (statusMsg === msg && statusSticky) return;
    setStatus(msg, true);
  }

  function clearSticky(): void {
    if (!statusSticky) return;
    window.clearTimeout(statusTimer);
    statusTimer = 0;
    statusMsg = '';
    statusSticky = false;
    render();
  }

  function setNowDom(title: string, artist: string, art: string): void {
    if (domNow.title !== title) {
      domNow.title = title;
      nowTitle.textContent = title;
    }
    if (domNow.artist !== artist) {
      domNow.artist = artist;
      nowArtist.textContent = artist;
      nowArtist.hidden = !artist;
    }
    if (domNow.art !== art) {
      domNow.art = art;
      if (art) {
        nowArt.src = art;
        nowArt.alt = title ? `${title} cover` : '';
        nowArt.hidden = false;
      } else {
        nowArt.hidden = true;
        nowArt.removeAttribute('src');
        nowArt.alt = '';
      }
    } else if (art && title && nowArt.alt !== `${title} cover`) {
      nowArt.alt = `${title} cover`;
    }
  }

  function renderTimeline(pos: number, total: number): void {
    const safeTotal = Math.max(0, total);
    const safePos = safeTotal > 0 ? Math.min(safeTotal, Math.max(0, pos)) : 0;
    const liveNow = isLiveDuration(safeTotal);
    durTime.textContent = liveNow ? 'LIVE' : fmt(safeTotal);
    curTime.textContent = liveNow ? 'LIVE' : fmt(safePos);
    const ratio = liveNow ? 1 : safeTotal > 0 ? safePos / safeTotal : 0;
    seek.value = String(Math.round(ratio * 1000));
    seek.style.setProperty('--fill', `${(ratio * 100).toFixed(2)}%`);
    seek.setAttribute('aria-valuetext', liveNow ? 'Live stream' : `${fmt(safePos)} of ${fmt(safeTotal)}`);
  }

  function livePosition(): number {
    if (!live) return 0;
    const delta = live.isPlaying ? performance.now() - live.polledAt : 0;
    const raw = live.progress + delta;
    return live.duration > 0 ? Math.max(0, Math.min(live.duration, raw)) : Math.max(0, raw);
  }

  function embedPosition(): number {
    if (duration <= 0) return 0;
    const delta = !paused ? performance.now() - embedPosAt : 0;
    return Math.max(0, Math.min(duration, position + delta));
  }

  function currentItem(): EmbedItem | null {
    return index >= 0 && index < queue.length ? queue[index] : null;
  }

  function isYoutubeItem(item: EmbedItem | null): item is { kind: 'youtube'; track: YtTrack } {
    return item?.kind === 'youtube';
  }

  function isCollectionUrl(url: string): boolean {
    const kind = kindOf(url);
    return kind !== 'track' && kind !== 'episode';
  }

  function isCollection(): boolean {
    const item = currentItem();
    return !!item && item.kind === 'spotify' && isCollectionUrl(item.url);
  }

  function pauseEmbed(): void {
    userPaused = true;
    if (!paused) {
      position = embedPosition();
      embedPosAt = performance.now();
      paused = true;
    }
    ytWantPlay = false;
    ytStartingAt = 0;
    if (controller) controller.pause();
    if (ytPlayer) ytPlayer.pauseVideo();
  }

  function isSpotifyRoute(): boolean {
    return (location.hash.slice(1) || 'home') === 'spotify';
  }

  function openPlayer(): void {
    bar.hidden = false;
    if (playerOpen) return;
    playerOpen = true;
    save(PLAYER_OPEN_KEY, true);
    render();
  }

  function closePlayer(): void {
    if (!playerOpen) return;
    playerOpen = false;
    save(PLAYER_OPEN_KEY, false);
    bar.hidden = true;
    // Stop audio started inside MindDesk so it does not keep playing invisibly.
    if (computedMode() === 'embed') {
      pauseEmbed();
      render();
    }
  }

  function renderSpotifyCard(): void {
    const connected = !!auth;
    spLive.dataset.state = connected ? 'on' : 'off';
    if (connected) {
      spLiveTitle.textContent = live?.device ? `Connected — ${live.device}` : 'Connected to Spotify';
      spLiveText.textContent = live
        ? live.isPlaying
          ? `Playing ${live.title}${live.artist ? ' — ' + live.artist : ''} · control it from the bar above or paste a link below.`
          : `Paused on ${live.title}${live.artist ? ' — ' + live.artist : ''} · control it from the bar above or paste a link below.`
        : liveBlocked
          ? 'Spotify refused the request. Read the message below for the exact reason.'
          : 'Start a song in the Spotify app (or paste a link below) and it appears in the bar above.';
      spLiveBtn.textContent = 'Disconnect';
      spLiveBtn.title = 'Disconnect Spotify from MindDesk';
      spSetupHint.textContent = SETUP_HINT;
    } else {
      spLiveTitle.textContent = 'Spotify account';
      spLiveText.textContent =
        'Optional: connect a Spotify Premium account to mirror your Spotify app. No Premium? Just search any song below and play it free inside MindDesk.';
      spLiveBtn.textContent = clientId ? 'Connect Spotify' : 'Set up';
      spLiveBtn.title = clientId ? 'Connect your Spotify account' : 'Open the one-time setup';
    }
    if (document.activeElement !== spClientId) spClientId.value = clientId;
    spRedirect.textContent = redirectUri();
    const sfConnected = connected;
    sfBtn.textContent = sfConnected ? 'Play on Spotify' : 'Load player';
    sfHint.textContent = sfConnected
      ? 'Paste a playlist, album or track link to start it on your active Spotify device.'
      : 'Paste a Spotify track, playlist or album link, press Load player: a single track gets related songs automatically, and the mini player follows you across every page.';
    su.placeholder = sfConnected ? 'Paste a link to play it on your Spotify app' : 'Paste a Spotify playlist, album, or track link';
  }

  function render(): void {
    const m = computedMode();
    bar.hidden = !playerOpen;
    bar.dataset.mode = m;
    if (body.dataset.spotify !== m) body.dataset.spotify = m;
    statusEl.textContent = statusMsg;
    statusEl.hidden = !statusMsg;
    spMsg.textContent = statusMsg;
    spMsg.hidden = !statusMsg;
    connectBtn.hidden = m !== 'connect';

    const noItem = !currentItem() && m !== 'live';
    let playingNow = false;
    if (m === 'live' && live) {
      setNowDom(live.title, live.artist, live.art);
      deviceEl.textContent = live.device ? `On ${live.device}` : '';
      deviceEl.hidden = !live.device;
      deviceEl.title = live.device ? `Spotify is playing on ${live.device}` : '';
      playingNow = live.isPlaying;
      playBtn.disabled = false;
      prevBtn.disabled = false;
      nextBtn.disabled = false;
      shuffleBtn.disabled = false;
      shuffleBtn.setAttribute('aria-pressed', String(live.shuffle));
      shuffleBtn.title = live.shuffle ? 'Shuffle on (Spotify)' : 'Shuffle off (Spotify)';
      repeatBtn.disabled = false;
      repeatBtn.setAttribute('aria-pressed', String(live.repeat !== 'off'));
      repeatBtn.dataset.repeat = live.repeat;
      repeatBtn.title =
        live.repeat === 'track' ? 'Repeat one (Spotify)' : live.repeat === 'context' ? 'Repeat all (Spotify)' : 'Repeat off (Spotify)';
      seek.disabled = live.duration <= 0;
      if (!dragging) renderTimeline(livePosition(), live.duration);
      if (live.isPlaying) pauseEmbed();
    } else if (m === 'embed') {
      setNowDom(embedNow.title, embedNow.artist, embedNow.art);
      deviceEl.hidden = true;
      playingNow = !paused;
      syncSearchHighlight();
      playBtn.disabled = false;
      const collection = isCollection();
      shuffleBtn.disabled = collection || queue.length < 2;
      shuffleBtn.setAttribute('aria-pressed', String(shuffle));
      shuffleBtn.title = shuffleBtn.disabled ? 'Search or open 2 or more tracks to shuffle' : 'Shuffle tracks in the queue';
      renderQueueRepeat();
      // Next is always available while a free track is loaded: if the queue has
      // run out, pressing Next finds more songs like the current one (radio).
      const canNext = !!currentItem();
      nextBtn.disabled = !canNext;
      nextBtn.title = canNext ? 'Next track' : 'No track loaded';
      prevBtn.disabled = false;
      prevBtn.title = 'Previous / restart';
      seek.disabled = duration <= 0 || isLiveDuration(duration);
      if (!dragging) renderTimeline(embedPosition(), duration);
    } else if (m === 'idle') {
      if (liveBlocked) setNowDom('Spotify blocked the request', 'See the message below — check Premium, or press Play for free music', '');
      else if (liveLoaded) setNowDom('Nothing playing on Spotify', 'Start a song in the Spotify app — or press Play for free music', '');
      else setNowDom('Connecting to Spotify…', 'Checking what is playing — or press Play for free music', '');
      deviceEl.hidden = true;
      playingNow = false;
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      shuffleBtn.disabled = true;
      shuffleBtn.setAttribute('aria-pressed', String(shuffle));
      renderQueueRepeat();
      seek.disabled = true;
      if (!dragging) renderTimeline(0, 0);
    } else {
      setNowDom('Free music', 'Press Play for a lo-fi study mix — or search any song', '');
      deviceEl.hidden = true;
      playingNow = false;
      prevBtn.disabled = true;
      nextBtn.disabled = true;
      shuffleBtn.disabled = true;
      shuffleBtn.setAttribute('aria-pressed', String(shuffle));
      renderQueueRepeat();
      seek.disabled = true;
      if (!dragging) renderTimeline(0, 0);
    }

    if (m !== 'live') playBtn.disabled = starterLoading;
    bar.classList.toggle('playing', playingNow);
    playBtn.setAttribute('aria-label', playingNow ? 'Pause' : 'Play');
    playBtn.title = playingNow ? 'Pause' : noItem ? 'Play a free lo-fi study mix' : 'Play';
    renderQueuePanel();
    renderSpotifyCard();
  }

  function renderQueueRepeat(): void {
    repeatBtn.disabled = false;
    repeatBtn.setAttribute('aria-pressed', String(repeat !== 'off'));
    repeatBtn.dataset.repeat = repeat === 'all' ? 'context' : repeat === 'one' ? 'one' : 'off';
    repeatBtn.setAttribute('aria-label', repeat === 'one' ? 'Repeat one' : repeat === 'all' ? 'Repeat all' : 'Repeat off');
    repeatBtn.title =
      repeat === 'one'
        ? 'Repeat one — replay this song'
        : repeat === 'all'
          ? 'Repeat all — loop the queue'
          : 'Repeat off';
  }

  // --- Token handling ---
  async function refreshAuth(force = false): Promise<string | null> {
    if (!auth) return null;
    if (!force && auth.expiresAt - Date.now() > 60_000) return auth.accessToken;
    if (refreshing) {
      const pending = await refreshing;
      return pending.token;
    }
    if (!auth.refreshToken) {
      expireAuth();
      return null;
    }
    const current = auth;
    refreshing = (async (): Promise<RefreshResult> => {
      try {
        const r = await fetch(TOKEN_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            grant_type: 'refresh_token',
            refresh_token: current.refreshToken,
            client_id: current.clientId || clientId,
          }),
        });
        if (!r.ok) return { token: null, invalid: r.status === 400 || r.status === 401 };
        const d = (await r.json()) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; scope?: unknown };
        if (typeof d.access_token !== 'string') return { token: null, invalid: false };
        if (!auth || auth !== current) return { token: d.access_token, invalid: false };
        auth = {
          ...current,
          accessToken: d.access_token,
          refreshToken: typeof d.refresh_token === 'string' && d.refresh_token ? d.refresh_token : current.refreshToken,
          expiresAt: Date.now() + (typeof d.expires_in === 'number' ? d.expires_in : 3600) * 1000,
          scope: typeof d.scope === 'string' ? d.scope : current.scope,
        };
        save('spotifyAuth', auth);
        return { token: auth.accessToken, invalid: false };
      } catch {
        return { token: null, invalid: false };
      }
    })();
    let result: RefreshResult;
    try {
      result = await refreshing;
    } finally {
      refreshing = null;
    }
    if (!result.token && result.invalid) {
      expireAuth();
      return null;
    }
    return result.token;
  }

  async function ensureToken(): Promise<string | null> {
    if (!auth) return null;
    if (auth.expiresAt - Date.now() > 60_000) return auth.accessToken;
    return refreshAuth(true);
  }

  async function apiFetch(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
    const token = await ensureToken();
    if (!token) throw new AuthMissingError('Not connected to Spotify');
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (init.body !== undefined && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    const r = await fetch(`https://api.spotify.com/v1${path}`, { ...init, headers });
    if (r.status === 401 && retry && TOKEN_RE.test(path)) {
      const fresh = await refreshAuth(true);
      if (fresh) return apiFetch(path, init, false);
    }
    return r;
  }

  async function apiError(r: Response): Promise<{ message: string; reason: string }> {
    try {
      const d = (await r.json()) as { error?: unknown };
      const e = d.error;
      if (typeof e === 'string') return { message: e, reason: '' };
      if (e && typeof e === 'object') {
        const o = e as { message?: unknown; reason?: unknown };
        return { message: typeof o.message === 'string' ? o.message : '', reason: typeof o.reason === 'string' ? o.reason : '' };
      }
    } catch {
      // ignore malformed error bodies
    }
    return { message: '', reason: '' };
  }

  function friendlyError(status: number, message: string, reason = ''): string {
    const m = message.toLowerCase();
    const rs = reason.toUpperCase();
    if (status === 403) {
      if (rs === 'PREMIUM_REQUIRED' || m.includes('premium')) {
        if (m.includes('owner of the app')) {
          return 'Spotify requires Premium on the account that owns this developer app for Web API access. Use a Premium account or the embed player below.';
        }
        return 'Spotify Premium is required for playback access and control from MindDesk.';
      }
      if (
        m.includes('not registered') ||
        m.includes('may not be registered') ||
        m.includes('allowlist') ||
        m.includes('check settings')
      ) {
        return 'This Spotify account is not allowed to use this developer app. Log in with the app owner account, or add this account under User Management in the Spotify Developer Dashboard.';
      }
      if (m.includes('restriction') || m.includes('restricted') || m.includes('local file') || rs === 'UNKNOWN') {
        return 'Spotify refused because playback is restricted — usually an ad, a local/offline file, or a device that does not accept commands. Start a normal online song in Spotify and try again.';
      }
      const detail = [message, reason].filter(Boolean).join(' / ');
      return detail
        ? `Spotify refused the request (403): ${detail}`
        : 'Spotify refused the request (403). Check Premium, User Management access, and the active device.';
    }
    if (status === 404 || rs === 'NO_ACTIVE_DEVICE') return 'Open Spotify on a device, press play once, then try again.';
    if (status === 429) return 'Spotify is rate-limiting requests — try again in a moment.';
    if (status === 401) return 'Spotify session expired. Press Connect Spotify to reconnect.';
    if (status >= 500) return 'Spotify is having trouble right now. Try again in a moment.';
    return message ? `Spotify: ${message}` : 'Spotify could not do that right now.';
  }

  // --- Live playback (Spotify Web API) ---
  function schedulePoll(delay?: number): void {
    window.clearTimeout(pollTimer);
    pollTimer = 0;
    if (!auth) return;
    const ms =
      delay ??
      (document.hidden ? 15000 : (live?.isPlaying ? 2500 : 5000) + (liveBackoff > 0 ? liveBackoff : 0));
    pollTimer = window.setTimeout(() => {
      pollTimer = 0;
      void pollLive();
    }, ms);
  }

  function nudge(ms = 650): void {
    window.clearTimeout(pollTimer);
    pollTimer = 0;
    if (!auth) return;
    pollTimer = window.setTimeout(() => {
      pollTimer = 0;
      if (polling) {
        pollAgain = true;
        return;
      }
      void pollLive();
    }, ms);
  }

  function applyLive(data: SpotifyPlayerResponse): void {
    const item = data.item ?? null;
    const playing = data.is_playing === true;
    const type = String(data.currently_playing_type ?? item?.type ?? 'unknown');
    if (!item && !playing && type !== 'ad') {
      live = null;
      endPinged = false;
      render();
      return;
    }
    let key = '';
    let title = '';
    let artist = '';
    let art = '';
    let url = '';
    if (item) {
      key = item.uri || item.id || `${item.name ?? ''}:${item.duration_ms ?? 0}`;
      if (item.type === 'episode' || item.show) {
        title = item.name || 'Podcast';
        artist = item.show?.name || 'Podcast';
        art = pickImage(item.images) || pickImage(item.show?.images);
      } else {
        title = item.name || 'Unknown track';
        artist = (item.artists ?? [])
          .map((a) => a.name)
          .filter((n): n is string => !!n)
          .join(', ');
        if (!artist) artist = item.is_local ? 'Local file' : 'Unknown artist';
        art = pickImage(item.album?.images) || pickImage(item.images);
      }
      url = item.external_urls?.spotify || '';
    } else {
      key = `${type}:${data.device?.name ?? ''}`;
      title = type === 'ad' ? 'Advertisement' : 'Spotify';
      artist = data.device?.name ? `Playing on ${data.device.name}` : 'Spotify';
    }
    const prev = live;
    const sameKey = prev?.key === key;
    const repeatState: RepeatMode = data.repeat_state === 'context' || data.repeat_state === 'track' ? data.repeat_state : 'off';
    const dur = typeof item?.duration_ms === 'number' && item.duration_ms > 0 ? item.duration_ms : sameKey ? prev!.duration : 0;
    const progress = Math.max(0, typeof data.progress_ms === 'number' ? data.progress_ms : 0);
    live = {
      key,
      title,
      artist,
      art,
      url,
      duration: dur,
      progress,
      polledAt: performance.now(),
      isPlaying: playing,
      shuffle: data.shuffle_state === true,
      repeat: repeatState,
      device: data.device?.name || '',
      deviceType: data.device?.type || '',
    };
    if (!sameKey || (dur > 0 && progress < dur - 1500)) endPinged = false;
    if (playing) pauseEmbed();
    render();
  }

  async function pollLive(): Promise<void> {
    if (!auth || polling) return;
    polling = true;
    try {
      const r = await apiFetch('/me/player?additional_types=episode');
      if (!auth) return;
      if (r.status === 204) {
        liveLoaded = true;
        liveBlocked = false;
        live = null;
        liveFail = 0;
        liveBackoff = 0;
        endPinged = false;
        clearSticky();
        render();
      } else if (r.ok) {
        const data = (await r.json()) as SpotifyPlayerResponse;
        if (!auth) return;
        liveLoaded = true;
        liveBlocked = false;
        liveFail = 0;
        liveBackoff = 0;
        clearSticky();
        applyLive(data);
      } else if (r.status === 429) {
        const retry = Number(r.headers.get('Retry-After') ?? '3');
        liveBackoff = Math.min(30000, Math.max(1000, (Number.isFinite(retry) ? retry : 3) * 1000));
      } else if (r.status === 403) {
        const err = await apiError(r);
        if (!auth) return;
        liveLoaded = true;
        liveBlocked = true;
        liveFail = 0;
        liveBackoff = 30000;
        const usingFreePlayer = embedLoaded && isYoutubeItem(currentItem()) && !paused;
        if (!usingFreePlayer) setSticky(friendlyError(403, err.message, err.reason));
      } else {
        liveFail++;
        if (liveFail >= 2) setSticky("Can't reach Spotify. Retrying…");
      }
    } catch (err) {
      if (!(err instanceof AuthMissingError)) {
        liveFail++;
        if (liveFail >= 2) setSticky("Can't reach Spotify. Retrying…");
      }
    } finally {
      polling = false;
      if (auth) {
        if (pollAgain) {
          pollAgain = false;
          schedulePoll(600);
        } else {
          schedulePoll();
        }
      }
    }
  }

  function startLive(): void {
    liveLoaded = false;
    liveBlocked = false;
    live = null;
    liveFail = 0;
    liveBackoff = 0;
    endPinged = false;
    pollAgain = false;
    pauseEmbed();
    render();
    void pollLive();
  }

  function stopLive(): void {
    window.clearTimeout(pollTimer);
    pollTimer = 0;
    pollAgain = false;
    live = null;
    liveLoaded = false;
    liveBlocked = false;
    liveFail = 0;
    liveBackoff = 0;
    endPinged = false;
    refreshing = null;
  }

  function disconnectManual(): void {
    stopLive();
    auth = null;
    save('spotifyAuth', null);
    spSetupHint.textContent = SETUP_HINT;
    restoreEmbedIfAny();
    warmIdleYoutube();
    setStatus('Spotify disconnected.', false, 4000);
  }

  function expireAuth(): void {
    stopLive();
    auth = null;
    save('spotifyAuth', null);
    restoreEmbedIfAny();
    warmIdleYoutube();
    setStatus('Spotify session expired. Press Connect Spotify to reconnect.', true);
  }

  async function liveControl(fn: () => Promise<Response>): Promise<void> {
    pauseEmbed();
    try {
      const r = await fn();
      if (r.ok || r.status === 204) {
        nudge(650);
        return;
      }
      const err = await apiError(r);
      setStatus(friendlyError(r.status, err.message, err.reason), false, 9000);
      nudge(700);
    } catch (e) {
      if (e instanceof AuthMissingError) return;
      setStatus('Could not reach Spotify. Check your connection.', false, 6000);
    }
  }

  async function playOnSpotify(url: string): Promise<void> {
    const match = url.match(/\/(track|episode|album|playlist|artist|show)\/([A-Za-z0-9]+)/);
    if (!match) return;
    const kind = match[1];
    const id = match[2];
    const payload =
      kind === 'track' || kind === 'episode'
        ? { uris: [`spotify:${kind}:${id}`] }
        : { context_uri: `spotify:${kind}:${id}` };
    openPlayer();
    pauseEmbed();
    try {
      const r = await apiFetch('/me/player/play', { method: 'PUT', body: JSON.stringify(payload) });
      if (r.ok || r.status === 204) {
        setStatus('Starting on Spotify…', false, 2500);
        nudge(800);
        window.setTimeout(() => {
          if (auth) nudge(600);
        }, 2200);
        return;
      }
      const err = await apiError(r);
      setStatus(friendlyError(r.status, err.message, err.reason), false, 9000);
      nudge(700);
    } catch (e) {
      if (e instanceof AuthMissingError) return;
      setStatus('Could not reach Spotify. Check your connection.', false, 6000);
    }
  }

  function openSetup(hint?: string): void {
    const open = (): void => {
      spSetup.open = true;
      spSetupHint.textContent = hint ?? SETUP_HINT;
      spLive.scrollIntoView({ behavior: 'smooth', block: 'center' });
      spClientId.focus({ preventScroll: true });
    };
    if (body.dataset.page !== 'spotify') {
      location.hash = 'spotify';
      window.setTimeout(open, 90);
    } else {
      open();
    }
  }

  async function startAuth(id: string): Promise<void> {
    const clean = id.trim();
    if (!clean) {
      openSetup('Paste your Spotify Client ID first.');
      return;
    }
    clientId = clean;
    save('spotifyClientId', clean);
    try {
      const verifier = randomString(64);
      const state = randomString(24);
      const redirect = redirectUri();
      const challenge = await sha256Base64Url(verifier);
      const pending: PendingAuth = { verifier, state, redirectUri: redirect, clientId: clean, returnHash: location.hash };
      sessionStorage.setItem(PKCE_KEY, JSON.stringify(pending));
      const url = new URL(AUTHORIZE_URL);
      url.search = new URLSearchParams({
        response_type: 'code',
        client_id: clean,
        scope: SCOPES,
        redirect_uri: redirect,
        state,
        code_challenge_method: 'S256',
        code_challenge: challenge,
      }).toString();
      location.href = url.toString();
    } catch {
      setStatus('Could not start Spotify sign-in in this browser.', false, 8000);
    }
  }

  async function handleRedirect(): Promise<void> {
    const params = new URLSearchParams(location.search);
    const code = params.get('code');
    const state = params.get('state');
    const error = params.get('error');
    if (!code && !state && !error) return;
    const pending = loadPending();
    history.replaceState(null, '', location.pathname + location.hash);
    if (pending?.returnHash && location.hash !== pending.returnHash) location.hash = pending.returnHash;
    clearPending();
    if (error) {
      setStatus(
        error === 'access_denied'
          ? 'Spotify connection was cancelled.'
          : `Spotify sign-in failed (${error}). Make sure ${redirectUri()} is saved under Redirect URIs in the same Spotify app that owns your Client ID, then press Connect again.`,
        false,
        12000,
      );
      return;
    }
    if (!code || !state || !pending || pending.state !== state) {
      setStatus(
        `Spotify sign-in expired. Make sure ${redirectUri()} is the Redirect URI saved in your Spotify app, then press Connect Spotify to try again.`,
        false,
        12000,
      );
      return;
    }
    try {
      const r = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: pending.redirectUri,
          client_id: pending.clientId || clientId,
          code_verifier: pending.verifier,
        }),
      });
      if (!r.ok) throw new Error(`token ${r.status}`);
      const d = (await r.json()) as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; scope?: unknown };
      if (typeof d.access_token !== 'string') throw new Error('missing token');
      auth = {
        accessToken: d.access_token,
        refreshToken: typeof d.refresh_token === 'string' ? d.refresh_token : '',
        expiresAt: Date.now() + (typeof d.expires_in === 'number' ? d.expires_in : 3600) * 1000,
        clientId: pending.clientId || clientId,
        scope: typeof d.scope === 'string' ? d.scope : SCOPES,
      };
      if (auth.clientId) {
        clientId = auth.clientId;
        save('spotifyClientId', clientId);
      }
      save('spotifyAuth', auth);
      setStatus('');
      startLive();
    } catch {
      setStatus('Could not finish connecting to Spotify. Please try again.', false, 9000);
    }
  }

  // --- In-page embed fallback (Spotify links + free music search) ---
  const musicResults = byId<HTMLDivElement>('musicResults');
  const queuePanel = byId<HTMLDivElement>('spQueue');
  const spotifyHolder = byId('player');
  const ytHolder = byId('ytPlayer');

  async function showNow(
    key: string,
    url: string | null,
    fallback?: { title: string; artist?: string },
  ): Promise<void> {
    if (key === nowKey) return;
    nowKey = key;
    const seq = ++nowSeq;
    const cached = url ? metaCache.get(url) : undefined;
    if (cached) {
      embedNow = { title: cached.title, artist: cached.artist || (url ? kindLabel(url) : ''), art: cached.art };
      if (computedMode() === 'embed') render();
      return;
    }
    if (fallback) {
      embedNow = { title: fallback.title, artist: fallback.artist ?? '', art: '' };
      if (computedMode() === 'embed') render();
    }
    if (!url) return;
    const meta = await fetchMeta(url);
    if (seq !== nowSeq || !meta) return;
    // A slow Spotify metadata response must never replace a YouTube track that
    // started playing in the meantime.
    const cur = currentItem();
    if (cur && cur.kind !== 'spotify') return;
    embedNow = { title: meta.title, artist: meta.artist || kindLabel(url), art: meta.art };
    if (computedMode() === 'embed') render();
  }

  function showPlayingUri(uri: unknown): void {
    if (typeof uri !== 'string') return;
    // The pausing Spotify iframe keeps reporting its old URI while a free
    // YouTube track is playing; ignore it so it cannot overwrite the song title.
    const item = currentItem();
    if (!item || item.kind !== 'spotify') return;
    const m = uri.match(/^spotify:(track|episode):([A-Za-z0-9]+)$/);
    if (!m) return;
    void showNow(`uri:${uri}`, `https://open.spotify.com/${m[1]}/${m[2]}`);
  }

  function syncSearchHighlight(): void {
    const item = currentItem();
    const playingId = isYoutubeItem(item) ? item.track.id : '';
    musicResults.querySelectorAll<HTMLButtonElement>('.song-row').forEach((row) => {
      const on = !!playingId && row.dataset.id === playingId;
      row.classList.toggle('playing', on);
      row.setAttribute('aria-current', on ? 'true' : 'false');
    });
  }

  let queuePanelKey = '';

  /** Spotify-style queue: shows the current song and what plays next, one by one. */
  function renderQueuePanel(): void {
    const visible = computedMode() !== 'live' && queue.length > 0 && (computedMode() === 'embed' || currentItem() !== null);
    if (!visible) {
      queuePanel.hidden = true;
      if (queuePanelKey !== '') {
        queuePanelKey = '';
        queuePanel.replaceChildren();
      }
      return;
    }
    const current = currentItem();
    const key = [
      index,
      repeat,
      shuffle ? 's' : 'n',
      paused ? 'p' : 'r',
      radioLoading ? 'l' : 'n',
      embedNow.title,
      embedNow.artist,
      embedNow.art,
      ...queue.map((it) => (it.kind === 'youtube' ? `y:${it.track.id}` : `s:${it.url}`)),
    ].join('|');
    if (key === queuePanelKey) return;
    queuePanelKey = key;
    queuePanel.hidden = false;
    queuePanel.replaceChildren();

    const card = document.createElement('section');
    card.className = 'sp-queue-card';
    card.setAttribute('aria-label', 'Play queue');

    const head = document.createElement('div');
    head.className = 'sp-queue-head';
    const copy = document.createElement('div');
    copy.className = 'sp-queue-copy';
    const heading = document.createElement('strong');
    heading.textContent = 'Play queue';
    const hint = document.createElement('small');
    hint.textContent =
      repeat === 'one'
        ? 'Repeat one is on — this song will replay until you switch it off.'
        : shuffle
          ? 'Shuffle is on — songs play one by one in random order, with more added automatically.'
          : 'Songs play one by one — when the list runs out, more related songs are added automatically.';
    copy.append(heading, hint);
    const nextTrackBtn = document.createElement('button');
    nextTrackBtn.type = 'button';
    nextTrackBtn.className = 'sp-next-btn';
    nextTrackBtn.textContent = radioLoading ? 'Finding more songs…' : 'Next track ▸';
    nextTrackBtn.disabled = !current || radioLoading;
    nextTrackBtn.title = radioLoading ? 'Finding more songs like this…' : 'Play the next track now';
    nextTrackBtn.onclick = () => {
      autoSkips = 0;
      void skipNextTrack();
    };
    head.append(copy, nextTrackBtn);

    let upNextAt = -1;
    const currentCollection = current?.kind === 'spotify' && isCollection();
    if (!shuffle && repeat !== 'one' && !currentCollection) {
      for (let pick = index + 1; pick < queue.length; pick++) {
        const it = queue[pick];
        if (it.kind === 'youtube' && ytFailed.has(it.track.id)) continue;
        upNextAt = pick;
        break;
      }
    }

    const list = document.createElement('ol');
    list.className = 'sp-queue-list';
    queue.forEach((it, at) => {
      const isCurrent = at === index;
      let rowTitle = '';
      let rowMeta = '';
      let rowArt = '';
      if (it.kind === 'youtube') {
        rowTitle = it.track.title;
        rowMeta = [it.track.channel, it.track.duration].filter(Boolean).join(' · ');
        rowArt = it.track.thumb || `https://i.ytimg.com/vi/${it.track.id}/mqdefault.jpg`;
      } else {
        const label = kindLabel(it.url);
        const cached = metaCache.get(it.url);
        const metaTitle = isCurrent ? (embedNow.title !== 'Spotify' ? embedNow.title : '') : cached?.title || '';
        const metaArtist = isCurrent ? embedNow.artist : cached?.artist || '';
        const metaArt = isCurrent ? embedNow.art : cached?.art || '';
        rowTitle = metaTitle || label || 'Spotify track';
        rowMeta = metaArtist || it.url.replace(/^https?:\/\/(?:open\.)?spotify\.com\//i, '');
        rowArt = metaArt;
      }

      const li = document.createElement('li');
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'song-row queue-row';
      row.classList.toggle('playing', isCurrent);
      row.setAttribute('aria-current', isCurrent ? 'true' : 'false');
      row.title = isCurrent ? `Restart ${rowTitle}` : `Play ${rowTitle}`;

      const num = document.createElement('span');
      num.className = 'song-num';
      num.textContent = String(at + 1);

      let art: HTMLElement;
      if (rowArt) {
        const img = document.createElement('img');
        img.className = 'song-art';
        img.src = rowArt;
        img.alt = '';
        img.loading = 'lazy';
        if (it.kind === 'youtube') {
          img.addEventListener(
            'error',
            () => {
              img.src = `https://i.ytimg.com/vi/${it.track.id}/mqdefault.jpg`;
            },
            { once: true },
          );
        }
        art = img;
      } else {
        const fallback = document.createElement('span');
        fallback.className = 'song-art queue-art-fallback';
        fallback.textContent = '♪';
        fallback.setAttribute('aria-hidden', 'true');
        art = fallback;
      }

      const info = document.createElement('span');
      info.className = 'song-info';
      const title = document.createElement('strong');
      title.textContent = rowTitle;
      const meta = document.createElement('small');
      meta.textContent = rowMeta;
      info.append(title, meta);

      const state = document.createElement('span');
      state.className = 'queue-state';
      if (isCurrent) state.textContent = paused ? 'Paused' : 'Now playing';
      else if (at === upNextAt) state.textContent = 'Up next';
      else state.textContent = '▶';

      row.append(num, art, info, state);
      row.onclick = () => {
        autoSkips = 0;
        void goTo(at, true).catch(() => {
          setStatus('Could not play that song right now. Try another result.', false, 8000);
        });
      };
      li.append(row);
      list.append(li);
    });
    card.append(head, list);
    queuePanel.append(card);
  }

  function renderSearchResults(results: YtTrack[], query: string): void {
    musicResults.replaceChildren();
    const head = document.createElement('div');
    head.className = 'music-results-head';
    const heading = document.createElement('strong');
    heading.textContent = `Results for “${query}”`;
    const hint = document.createElement('small');
    hint.textContent = results.length
      ? `${results.length} songs · pick any song — they play one by one automatically`
      : 'No songs found. Try a different spelling or add the singer name.';
    head.append(heading, hint);
    musicResults.append(head);
    if (results.length === 0) return;

    const list = document.createElement('div');
    list.className = 'music-list';
    results.forEach((track, i) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'song-row';
      row.dataset.id = track.id;
      row.title = `Play ${track.title}`;

      const num = document.createElement('span');
      num.className = 'song-num';
      num.textContent = String(i + 1);

      const img = document.createElement('img');
      img.className = 'song-art';
      img.src = track.thumb || `https://i.ytimg.com/vi/${track.id}/mqdefault.jpg`;
      img.alt = '';
      img.loading = 'lazy';
      img.addEventListener(
        'error',
        () => {
          img.src = `https://i.ytimg.com/vi/${track.id}/mqdefault.jpg`;
        },
        { once: true },
      );

      const info = document.createElement('span');
      info.className = 'song-info';
      const title = document.createElement('strong');
      title.textContent = track.title;
      const meta = document.createElement('small');
      meta.textContent = [track.channel, track.duration].filter(Boolean).join(' · ');
      info.append(title, meta);

      const play = document.createElement('span');
      play.className = 'song-play';
      play.setAttribute('aria-hidden', 'true');
      play.textContent = '▶';

      row.append(num, img, info, play);
      row.onclick = () => playSearchResult(i);
      list.append(row);
    });
    musicResults.append(list);
    syncSearchHighlight();
    musicResults.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function fetchMusic(query: string): Promise<YtTrack[]> {
    const r = await fetch(`/api/music-search.php?q=${encodeURIComponent(query)}`);
    const data = (await r.json()) as { results?: unknown; error?: unknown };
    if (!r.ok || !Array.isArray(data.results)) {
      throw new Error(typeof data.error === 'string' ? data.error : 'Search failed');
    }
    const results: YtTrack[] = [];
    for (const raw of data.results) {
      const track = normalizeTrack(raw);
      if (track && !results.some((t) => t.id === track.id)) results.push(track);
    }
    return results;
  }

  function saveYoutubeQueue(): void {
    const tracks: YtTrack[] = [];
    let at = 0;
    for (let k = 0; k < queue.length; k++) {
      const it = queue[k];
      if (it.kind !== 'youtube') continue;
      if (k === index) at = tracks.length;
      tracks.push(it.track);
    }
    const trimmed = tracks.slice(0, MAX_QUEUE);
    if (trimmed.length === 0) return;
    save(TRACK_STORE_KEY, trimmed);
    save(TRACK_INDEX_KEY, Math.min(at, trimmed.length - 1));
    save(MUSIC_KIND_KEY, 'youtube');
  }

  /** Restore the last YouTube queue without creating an iframe; the Play button starts it. */
  function restoreSavedMusic(): boolean {
    if (load<unknown>(MUSIC_KIND_KEY, '') === 'spotify') return false;
    const stored = load<unknown>(TRACK_STORE_KEY, []);
    const tracks: YtTrack[] = [];
    if (Array.isArray(stored)) {
      for (const raw of stored) {
        const track = normalizeTrack(raw);
        if (track && !tracks.some((t) => t.id === track.id)) tracks.push(track);
      }
    }
    const trimmed = tracks.slice(0, MAX_QUEUE);
    if (trimmed.length === 0) return false;
    queue.length = 0;
    for (const t of trimmed) queue.push({ kind: 'youtube', track: t });
    const rawIdx = load<unknown>(TRACK_INDEX_KEY, 0);
    const savedIdx = typeof rawIdx === 'number' && Number.isFinite(rawIdx) ? Math.round(rawIdx) : 0;
    index = Math.max(0, Math.min(trimmed.length - 1, savedIdx));
    const track = trimmed[index];
    embedLoaded = true;
    paused = true;
    duration = 0;
    position = 0;
    embedPosAt = performance.now();
    ytEndHandled = false;
    embedNow = {
      title: track.title,
      artist: track.channel || 'YouTube Music',
      art: track.thumb || `https://i.ytimg.com/vi/${track.id}/mqdefault.jpg`,
    };
    return true;
  }

  function cancelStarter(): void {
    starterToken++;
    if (!starterLoading) return;
    starterLoading = false;
    if (statusMsg === 'Loading a free lo-fi study mix…') setStatus('', false);
    else render();
  }

  async function prefetchStarter(): Promise<void> {
    if (auth || starterPrefetching) return;
    starterPrefetching = true;
    try {
      const fetched = await fetchMusic(STARTER_QUERY);
      if (auth) return;
      // Prefer regular songs over live radio streams for the one-click starter mix.
      const songs = fetched.filter((t) => !LIVE_TITLE_RE.test(t.title));
      const results = (songs.length > 0 ? songs : fetched).slice(0, MAX_QUEUE);
      if (results.length === 0) return;
      starterTracks = results;
      save(STARTER_STORE_KEY, { at: Date.now(), tracks: results });
      // Still idle on a warmed player: pre-cue the fresh first track so the next
      // Play tap can start it with a direct playVideo() call inside the gesture.
      if (!auth && !embedLoaded && currentItem() === null && paused && ytPlayer && !ytWantPlay) {
        const first = results.find((t) => !ytFailed.has(t.id));
        if (first && first.id !== ytCuedId) {
          try {
            cueYoutube(ytPlayer, first.id);
            if (computedMode() === 'embed') render();
          } catch {
            // ignore cue failures; the fallback mix is still playable
          }
        }
      }
    } catch {
      // Keep the cached/fallback starter mix.
    } finally {
      starterPrefetching = false;
    }
  }

  /** Start the prefetched starter mix synchronously from the Play click gesture. */
  function startStarterNow(): boolean {
    const base = starterTracks.length > 0 ? starterTracks : FALLBACK_STARTER_TRACKS;
    if (base.length === 0) return false;
    let startAt = base.findIndex((t) => !ytFailed.has(t.id));
    if (startAt < 0) {
      ytFailed.clear();
      startAt = 0;
    }
    cancelStarter();
    clearSticky();
    queueGeneration++;
    queue.length = 0;
    for (const t of base) queue.push({ kind: 'youtube', track: t });
    repeat = 'all';
    save('spotifyRepeat', repeat);
    autoSkips = 0;
    setStatus('', false);
    void goTo(startAt, true).catch(() => {
      setStatus('Could not start playback right now. Check your connection and try again.', false, 8000);
    });
    return true;
  }

  async function startStarterStation(): Promise<void> {
    if (starterLoading) return;
    const token = ++starterToken;
    starterLoading = true;
    clearSticky();
    setStatus('Loading a free lo-fi study mix…', false, 12000);
    try {
      const fetched = await fetchMusic(STARTER_QUERY);
      if (token !== starterToken) return;
      if (fetched.length === 0) throw new Error('No songs found');
      if (auth && live?.isPlaying) {
        starterLoading = false;
        setStatus('', false);
        return;
      }
      // Prefer regular songs over live radio streams for the one-click starter mix.
      const songs = fetched.filter((t) => !LIVE_TITLE_RE.test(t.title));
      const results = (songs.length > 0 ? songs : fetched).slice(0, MAX_QUEUE);
      starterTracks = results;
      save(STARTER_STORE_KEY, { at: Date.now(), tracks: results });
      ytFailed.clear();
      queueGeneration++;
      queue.length = 0;
      for (const t of results) queue.push({ kind: 'youtube', track: t });
      repeat = 'all';
      save('spotifyRepeat', repeat);
      autoSkips = 0;
      starterLoading = false;
      await goTo(0, true);
      if (token === starterToken) setStatus('', false);
    } catch (err) {
      if (token !== starterToken) return;
      starterLoading = false;
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setStatus(`Could not start free music right now${detail}. Open the Spotify page to search for a song.`, false, 9000);
    }
  }

  async function searchMusic(rawQuery: string): Promise<void> {
    const query = rawQuery.trim();
    if (!query) return;
    const seq = ++searchSeq;
    musicResults.hidden = false;
    musicResults.replaceChildren();
    const note = document.createElement('p');
    note.className = 'music-note';
    note.textContent = `Searching for “${query}”…`;
    musicResults.append(note);
    try {
      const results = await fetchMusic(query);
      if (seq !== searchSeq) return;
      searchResults = results;
      renderSearchResults(results, query);
    } catch (err) {
      if (seq !== searchSeq) return;
      musicResults.replaceChildren();
      const p = document.createElement('p');
      p.className = 'music-note';
      p.textContent = `Could not search right now${err instanceof Error && err.message ? ` (${err.message})` : ''}. Try again in a moment.`;
      musicResults.append(p);
    }
  }

  function playSearchResult(i: number): void {
    const track = searchResults[i];
    if (!track) return;
    cancelStarter();
    ytFailed.clear();
    queueGeneration++;
    queue.length = 0;
    for (const t of searchResults) queue.push({ kind: 'youtube', track: t });
    // Search results behave like a playlist: play one by one, then continue with
    // related songs. Repeat one must be chosen explicitly.
    repeat = 'all';
    save('spotifyRepeat', repeat);
    autoSkips = 0;
    clearSticky();
    void goTo(i, true).catch(() => {
      setStatus('Could not play that song right now. Try another result.', false, 8000);
    });
    syncSearchHighlight();
  }

  function replay(): void {
    const item = currentItem();
    if (!item) return;
    if (item.kind === 'youtube') {
      void goTo(index, true).catch(() => {});
      return;
    }
    if (!controller) return;
    if (isCollection()) {
      controller.loadEntity(item.url);
      controller.play();
    } else {
      controller.seek(0);
      controller.play();
    }
  }

  function buildRadioQueries(title: string, artist: string): string[] {
    const queries: string[] = [];
    const cleanArtist = cleanArtistName(artist);
    const cleanTitle = title
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const genericArtist = /^(youtube|youtube music|spotify|various artists|topic|music|songs|unknown)$/i;
    if (cleanArtist && !genericArtist.test(cleanArtist)) {
      queries.push(`${cleanArtist} songs`);
      queries.push(`${cleanArtist} hits`);
    }
    if (cleanTitle) {
      queries.push(`${cleanTitle} songs`);
      queries.push(`songs like ${cleanTitle}`);
    }
    return [...new Set(queries)].slice(0, 3);
  }

  function radioKeyFor(item: EmbedItem): string {
    return item.kind === 'youtube' ? `yt:${item.track.id}` : `sp:${item.url}`;
  }

  /**
   * Ask the free search endpoint for songs related to the current track. This is
   * what keeps playback going past the end of a short result list or a single
   * pasted Spotify link, instead of looping that one song forever.
   */
  async function fetchRadioFor(
    item: EmbedItem,
    task: { key: string; promise: Promise<number> },
    generation: number,
  ): Promise<YtTrack[]> {
    let title = '';
    let artist = '';
    if (item.kind === 'youtube') {
      title = item.track.title;
      artist = item.track.channel;
    } else {
      if (isCollectionUrl(item.url)) return [];
      const needsMeta = !embedNow.title || embedNow.title === 'Spotify' || !embedNow.artist;
      if (needsMeta) {
        const meta = await fetchMeta(item.url);
        if (radioTask !== task || queueGeneration !== generation) return [];
        if (meta && currentItem() === item) {
          embedNow = {
            title: meta.title,
            artist: meta.artist || kindLabel(item.url),
            art: meta.art || embedNow.art,
          };
          if (computedMode() === 'embed') render();
        }
      }
      if (radioTask !== task || queueGeneration !== generation) return [];
      if (embedNow.title && embedNow.title !== 'Spotify') {
        title = embedNow.title;
        artist = embedNow.artist;
      }
    }
    if (!title) return [];
    const queries = buildRadioQueries(title, artist);
    if (queries.length === 0) return [];

    const existingIds = new Set<string>();
    const existingTitles = new Set<string>();
    for (const it of queue) {
      if (it.kind !== 'youtube') continue;
      existingIds.add(it.track.id);
      const norm = normalizeTitle(it.track.title);
      if (norm) existingTitles.add(norm);
    }
    const seedTitle = normalizeTitle(title);
    if (seedTitle) existingTitles.add(seedTitle);

    const accepted: YtTrack[] = [];
    for (const query of queries) {
      if (radioTask !== task || queueGeneration !== generation) return [];
      let candidates: YtTrack[] = [];
      try {
        candidates = await fetchMusic(query);
      } catch {
        continue;
      }
      if (radioTask !== task || queueGeneration !== generation) return [];
      for (const track of candidates) {
        if (existingIds.has(track.id)) continue;
        if (LIVE_TITLE_RE.test(track.title)) continue;
        const norm = normalizeTitle(track.title);
        if (norm && existingTitles.has(norm)) continue;
        existingIds.add(track.id);
        if (norm) existingTitles.add(norm);
        accepted.push(track);
      }
      if (accepted.length >= 3) break;
    }
    return accepted;
  }

  function appendRadioTracks(tracks: YtTrack[]): number {
    let added = 0;
    for (const track of tracks) {
      if (queue.length >= MAX_QUEUE) {
        // Keep a rolling window: drop the oldest played song, never the current one.
        if (index <= 0) break;
        queue.shift();
        index--;
      }
      queue.push({ kind: 'youtube', track });
      added++;
    }
    if (added > 0) {
      if (isYoutubeItem(currentItem())) saveYoutubeQueue();
      if (computedMode() === 'embed') render();
    }
    return added;
  }

  /** Add related songs to the end of the queue (shared by prefetch and Next). */
  async function ensureRadioQueue(): Promise<number> {
    const item = currentItem();
    if (!item || computedMode() === 'live') return 0;
    if (item.kind === 'spotify' && isCollectionUrl(item.url)) return 0;
    const key = radioKeyFor(item);
    if (radioTask?.key === key && !radioTask.done) return radioTask.promise;
    const generation = queueGeneration;
    const task = { key, promise: Promise.resolve(0), done: false };
    // Publish the task before starting it: fetchRadioFor may check radioTask
    // synchronously before its first await.
    radioTask = task;
    radioLoading = true;
    if (computedMode() === 'embed') render();
    task.promise = (async () => {
      try {
        const tracks = await fetchRadioFor(item, task, generation);
        if (radioTask !== task || queueGeneration !== generation) return 0;
        if (tracks.length === 0) return 0;
        return appendRadioTracks(tracks);
      } catch {
        return 0;
      } finally {
        task.done = true;
        if (radioTask === task) {
          radioLoading = false;
          if (computedMode() === 'embed') render();
          // If the listener skipped to another song while this request was in
          // flight, start that song's related list now.
          const cur = currentItem();
          if (cur && radioKeyFor(cur) !== key) maybePrefetchRadio();
        }
      }
    })();
    return task.promise;
  }

  function nextUsableAhead(): number {
    let count = 0;
    for (let pick = index + 1; pick < queue.length; pick++) {
      const it = queue[pick];
      if (it.kind !== 'youtube' || !ytFailed.has(it.track.id)) count++;
    }
    return count;
  }

  /** Start loading related songs before the current list runs out. */
  function maybePrefetchRadio(): void {
    if (computedMode() !== 'embed' || repeat === 'one') return;
    const item = currentItem();
    if (!item || (item.kind === 'spotify' && isCollectionUrl(item.url))) return;
    const key = radioKeyFor(item);
    // Already fetched (or currently fetching) related songs for this exact track.
    if (radioTask?.key === key) return;
    if (radioLoading) return;
    const left = shuffle ? queue.length - 1 : nextUsableAhead();
    if (left > 2) return;
    void ensureRadioQueue().catch(() => {});
  }

  /**
   * Pick the next queue item. The current song is never returned as "next" while
   * another song exists, so finishing Hum Tum always moves on to a different track.
   * allowWrap=false asks only for a forward pick (shuffle may still pick any other
   * queued track), which lets the caller fetch radio songs before looping.
   */
  function nextQueueIndex(allowWrap = true): number {
    if (queue.length === 0) return -1;
    const current = currentItem();
    if (current?.kind === 'spotify' && isCollectionUrl(current.url)) return -1;
    const n = queue.length;
    if (n <= 1) return -1;
    const usable = (pick: number): boolean => {
      const it = queue[pick];
      return !!it && (it.kind !== 'youtube' || !ytFailed.has(it.track.id));
    };
    const retryOthers = (): number[] => {
      const all: number[] = [];
      for (let pick = 0; pick < n; pick++) {
        if (pick === index) continue;
        const it = queue[pick];
        if (it.kind === 'youtube') ytFailed.delete(it.track.id);
        all.push(pick);
      }
      return all;
    };
    if (shuffle) {
      const pool: number[] = [];
      for (let pick = 0; pick < n; pick++) {
        if (pick !== index && usable(pick)) pool.push(pick);
      }
      // If every other song was marked failed by a transient embed error, retry
      // those songs instead of falling back to repeating the current one.
      if (pool.length === 0) pool.push(...retryOthers());
      if (pool.length === 0) return -1;
      return pool[Math.floor(Math.random() * pool.length)];
    }
    for (let pick = index + 1; pick < n; pick++) {
      if (usable(pick)) return pick;
    }
    if (!allowWrap || repeat !== 'all') return -1;
    // Repeat all: wrap around the queue, but never pick the current song.
    for (let pick = 0; pick < index; pick++) {
      if (usable(pick)) return pick;
    }
    // If every other song was marked failed by a transient embed error, retry
    // them instead of falling back to the current song.
    for (const pick of retryOthers()) {
      if (pick < index) return pick;
    }
    return -1;
  }

  /** Find the next song, fetching related tracks first if the queue has run out. */
  async function nextTrackIndex(finished: EmbedItem, allowWrap: boolean): Promise<number> {
    if (!shuffle) {
      let next = nextQueueIndex(false);
      if (next >= 0) return next;
      await ensureRadioQueue();
      if (currentItem() !== finished) return -1;
      next = nextQueueIndex(false);
      if (next < 0 && allowWrap) next = nextQueueIndex(true);
      return next;
    }
    let next = nextQueueIndex(allowWrap);
    if (next >= 0) return next;
    await ensureRadioQueue();
    if (currentItem() !== finished) return -1;
    return nextQueueIndex(allowWrap);
  }

  /** Move on after a song finishes naturally. */
  async function advanceAfterEnd(finished: EmbedItem): Promise<void> {
    const seq = ++advanceSeq;
    const next = await nextTrackIndex(finished, true);
    if (seq !== advanceSeq || currentItem() !== finished) return;
    if (next >= 0) {
      void goTo(next, true).catch(() => {
        setStatus('Could not play the next song right now. Try another result.', false, 8000);
      });
      return;
    }
    setStatus('No more songs found right now. Search for another song to keep listening.', false, 7000);
    if (computedMode() === 'embed') render();
  }

  /** Manually skip to the next song (Next button / queue panel). */
  async function skipNextTrack(): Promise<void> {
    const item = currentItem();
    if (!item) return;
    if (item.kind === 'spotify' && isCollectionUrl(item.url)) {
      if (!controller) return;
      if (duration > 0) {
        // Let Spotify advance inside the playlist/album by jumping to the end of this track.
        controller.seek(Math.max(0, Math.floor(duration / 1000) - 1));
        controller.play();
      }
      return;
    }
    const seq = ++advanceSeq;
    let searchedForMore = false;
    let next = nextQueueIndex(false);
    if (next < 0) {
      searchedForMore = true;
      setStatus('Finding more songs like this…', false, 15000);
      await ensureRadioQueue();
      if (seq !== advanceSeq || currentItem() !== item) return;
      next = nextQueueIndex(false);
      if (next < 0) next = nextQueueIndex(true);
    }
    if (seq !== advanceSeq || currentItem() !== item) return;
    if (next >= 0) {
      if (searchedForMore) setStatus('', false);
      void goTo(next, true).catch(() => {
        setStatus('Could not play that song right now. Try another result.', false, 8000);
      });
      return;
    }
    setStatus('No more songs found right now. Search for another song to keep listening.', false, 7000);
    if (computedMode() === 'embed') render();
  }

  function armYoutubePlayback(): void {
    if (ytArmed) return;
    ytArmed = true;
    ytEndHandled = false;
    ytEndSeenAt = 0;
  }

  /** Move to the next queue item after the current YouTube track ends. */
  function handleYoutubeEnd(): void {
    if (ytEndHandled) return;
    ytEndHandled = true;
    ytEndSeenAt = 0;
    paused = true;
    ytWantPlay = false;
    ytStartingAt = 0;
    embedPosAt = performance.now();
    const finished = currentItem();
    if (repeat === 'one' && isYoutubeItem(finished)) {
      // Repeat one: replay only this song, from the beginning.
      replayYoutubeCurrent();
      return;
    }
    if (!finished) {
      if (computedMode() === 'embed') render();
      return;
    }
    void advanceAfterEnd(finished);
  }

  function onYtState(state: number): void {
    const YT = window.YT;
    if (!YT) return;
    const current = currentItem();
    if (!isYoutubeItem(current)) return;
    const S = YT.PlayerState;
    if (state === S.PLAYING) {
      paused = false;
      ytWantPlay = true;
      ytStartingAt = 0;
      autoSkips = 0;
      armYoutubePlayback();
      embedPosAt = performance.now();
      if (ytPlayer) {
        const d = ytPlayer.getDuration();
        if (Number.isFinite(d) && d > 0) duration = d * 1000;
        const c = ytPlayer.getCurrentTime();
        if (Number.isFinite(c) && c >= 0) position = c * 1000;
      }
      if (
        statusMsg === 'Your browser blocked playback — tap Play again to start the music.' ||
        statusMsg === 'Playback did not start — tap Play again to hear the music.'
      ) {
        setStatus('', false);
      } else {
        render();
      }
    } else if (state === S.BUFFERING) {
      paused = false;
      ytWantPlay = true;
      ytStartingAt = 0;
      armYoutubePlayback();
      embedPosAt = performance.now();
      if (computedMode() === 'embed') render();
    } else if (state === S.PAUSED) {
      paused = true;
      ytWantPlay = false;
      if (ytPlayer) {
        const c = ytPlayer.getCurrentTime();
        if (Number.isFinite(c) && c >= 0) position = c * 1000;
      }
      embedPosAt = performance.now();
      if (computedMode() === 'embed') render();
    } else if (state === S.ENDED) {
      // Ignore end states from a video that was already replaced, or when the
      // currently loaded track has not begun yet.
      if (!ytArmed) return;
      handleYoutubeEnd();
    }
  }

  function onYtAutoplayBlocked(): void {
    if (!ytWantPlay && !ytStartingAt) return;
    paused = true;
    ytWantPlay = false;
    ytStartingAt = 0;
    ytArmed = false;
    ytEndSeenAt = 0;
    if (ytPlayer) {
      const c = ytPlayer.getCurrentTime();
      if (Number.isFinite(c) && c >= 0) position = c * 1000;
    }
    embedPosAt = performance.now();
    setStatus('Your browser blocked playback — tap Play again to start the music.', false, 7000);
    if (computedMode() === 'embed') render();
  }

  function onYtError(): void {
    const wasRequested = ytWantPlay || ytStartingAt > 0 || !paused;
    ytArmed = false;
    ytEndSeenAt = 0;
    const item = currentItem();
    // A late error event from the song we just left must not mark the newly
    // selected song as failed (which would skip through the whole queue and
    // eventually wrap back to the first song).
    const loadedId = ytPlayer?.getVideoData?.()?.video_id;
    if (isYoutubeItem(item) && loadedId && loadedId !== item.track.id) return;
    if (ytCuedId) ytFailed.add(ytCuedId);
    if (!isYoutubeItem(item)) {
      paused = true;
      ytWantPlay = false;
      ytStartingAt = 0;
      if (computedMode() === 'embed') render();
      return;
    }
    ytFailed.add(item.track.id);
    if (!wasRequested) {
      // Error while silently pre-warming the next track: remember it so the
      // Play tap inside the user gesture can skip straight to a working track.
      paused = true;
      ytWantPlay = false;
      ytStartingAt = 0;
      if (computedMode() === 'embed') render();
      return;
    }
    if (ytErrorGuard === item.track.id) return;
    ytErrorGuard = item.track.id;
    paused = true;
    ytWantPlay = false;
    ytStartingAt = 0;
    embedPosAt = performance.now();
    autoSkips++;
    // Do not bounce between the same two songs forever if the embed rejects
    // every automatic track: stop after trying the whole queue once.
    if (autoSkips > Math.max(queue.length, 2)) {
      autoSkips = 0;
      setStatus('Could not play the next track here — tap a song in the list to try it.', false, 9000);
      if (computedMode() === 'embed') render();
      return;
    }
    const seq = ++advanceSeq;
    void skipAfterYoutubeError(item, seq);
  }

  async function skipAfterYoutubeError(
    item: { kind: 'youtube'; track: YtTrack },
    seq: number,
  ): Promise<void> {
    let next = nextQueueIndex(false);
    if (next < 0) {
      await ensureRadioQueue();
      if (seq !== advanceSeq || currentItem() !== item) return;
      next = nextQueueIndex(false);
      if (next < 0) next = nextQueueIndex(true);
    }
    if (seq !== advanceSeq || currentItem() !== item) return;
    if (next >= 0) {
      setStatus(`“${item.track.title}” isn't available here — skipping to the next track.`, false, 4000);
      void goTo(next, true).catch(() => {});
      return;
    }
    setStatus('This track could not be played here. Search for another song to keep listening.', false, 9000);
    if (computedMode() === 'embed') render();
  }

  function revealYtHolder(): void {
    spotifyHolder.hidden = true;
    ytHolder.hidden = false;
    ytHolder.classList.remove('prepared');
  }

  function cueYoutube(yt: YTPlayer, videoId: string): void {
    yt.cueVideoById(videoId);
    ytCuedId = videoId;
    paused = true;
    userPaused = false;
    ytWantPlay = false;
    ytStartingAt = 0;
    ytArmed = false;
    ytEndHandled = false;
    ytEndSeenAt = 0;
    duration = 0;
    position = 0;
    embedPosAt = performance.now();
  }

  function playYoutubeNow(item: { kind: 'youtube'; track: YtTrack }): void {
    const yt = ytPlayer;
    if (!yt) return;
    revealYtHolder();
    const track = item.track;
    if (ytCuedId === track.id) {
      const atEnd = yt.getPlayerState?.() === 0 || (duration > 0 && embedPosition() >= duration - 500);
      if (atEnd) yt.seekTo(0, true);
      yt.playVideo();
    } else {
      yt.loadVideoById(track.id);
      ytCuedId = track.id;
    }
    paused = false;
    userPaused = false;
    ytWantPlay = true;
    ytErrorGuard = '';
    ytStartingAt = performance.now();
    // Wait for this video's own BUFFERING/PLAYING state before accepting end
    // events, so an old ENDED state cannot skip the newly requested song.
    ytArmed = false;
    ytEndHandled = false;
    ytEndSeenAt = 0;
    embedPosAt = performance.now();
    render();
  }

  /** Restart the current YouTube track in place (used by Repeat one). */
  function replayYoutubeCurrent(): void {
    const yt = ytPlayer;
    const item = currentItem();
    if (!yt || !isYoutubeItem(item)) {
      if (index >= 0) void goTo(index, true).catch(() => {});
      return;
    }
    advanceSeq++;
    revealYtHolder();
    ytCuedId = item.track.id;
    yt.seekTo(0, true);
    yt.playVideo();
    paused = false;
    userPaused = false;
    ytWantPlay = true;
    ytErrorGuard = '';
    ytStartingAt = performance.now();
    ytArmed = false;
    ytEndHandled = false;
    ytEndSeenAt = 0;
    position = 0;
    embedPosAt = performance.now();
    render();
  }

  function warmYoutubePlayer(videoId: string): void {
    if (auth) return;
    if (ytPlayer) {
      if (paused && !ytWantPlay && !ytStartingAt && ytCuedId !== videoId) {
        try {
          cueYoutube(ytPlayer, videoId);
          if (computedMode() === 'embed') render();
        } catch {
          // ignore cue failures; Play will load the track directly
        }
      }
      return;
    }
    if (ytCreating) return;
    ytHolder.hidden = false;
    ytHolder.classList.add('prepared');
    void ensureYtPlayer(videoId, false).catch(() => {
      ytHolder.classList.remove('prepared');
      if (currentItem()?.kind !== 'youtube') ytHolder.hidden = true;
    });
  }

  function warmIdleYoutube(): void {
    if (auth) return;
    const current = currentItem();
    const first = starterTracks.find((t) => !ytFailed.has(t.id)) ?? starterTracks[0] ?? FALLBACK_STARTER_TRACKS[0];
    const warmId = isYoutubeItem(current) ? current.track.id : first?.id;
    if (warmId) warmYoutubePlayer(warmId);
  }

  function ensureYtPlayer(videoId: string, initialAutoplay = false): Promise<YTPlayer> {
    if (ytPlayer) return Promise.resolve(ytPlayer);
    if (!ytCreating) {
      ytCuedId = videoId;
      ytCreating = loadYouTubeApi()
        .then(
          (YT) =>
            new Promise<YTPlayer>((resolve) => {
              const mount = document.createElement('div');
              ytHolder.replaceChildren(mount);
              let player: YTPlayer;
              player = new YT.Player(mount, {
                width: '100%',
                height: '100%',
                videoId,
                playerVars: {
                  autoplay: initialAutoplay ? 1 : 0,
                  controls: 1,
                  rel: 0,
                  playsinline: 1,
                  iv_load_policy: 3,
                },
                events: {
                  onReady: () => {
                    ytPlayer = player;
                    resolve(player);
                  },
                  onStateChange: (e) => onYtState(e.data),
                  onError: () => onYtError(),
                  onAutoplayBlocked: () => onYtAutoplayBlocked(),
                },
              });
            }),
        )
        .catch((err: unknown) => {
          ytCreating = null;
          throw err;
        });
    }
    return ytCreating;
  }

  function bind(ctrl: EmbedController): void {
    ctrl.addListener('playback_started', (e) => {
      showPlayingUri(e.data?.playingURI);
    });
    ctrl.addListener('playback_update', (e) => {
      const d = e.data ?? {};
      const wasPaused = paused;
      if (typeof d.duration === 'number') duration = d.duration;
      if (typeof d.position === 'number') {
        position = d.position;
        embedPosAt = performance.now();
      }
      if (typeof d.isPaused === 'boolean') {
        paused = d.isPaused;
        embedPosAt = performance.now();
      }
      showPlayingUri(d.playingURI);
      const atEnd = duration > 0 && position >= duration - 700;
      if (!paused || !atEnd) endHandled = false;
      if (!wasPaused && paused && atEnd && !endHandled) {
        endHandled = true;
        const item = currentItem();
        if (item?.kind === 'spotify' && isCollectionUrl(item.url)) {
          if (repeat !== 'off') replay();
        } else if (item) {
          void advanceAfterEnd(item);
        }
      }
      if (computedMode() === 'embed') render();
    });
    ctrl.addListener('playback_error', () => {
      paused = true;
      if (computedMode() === 'embed') render();
    });
  }

  function ensureController(url: string): Promise<EmbedController> {
    if (controller) return Promise.resolve(controller);
    if (!creating) {
      creating = loadIframeApi()
        .then(
          (api) =>
            new Promise<EmbedController>((resolve) => {
              controllerUrl = url;
              api.createController(spotifyHolder, { url, width: '100%', height: 352 }, (ctrl) => {
                controller = ctrl;
                bind(ctrl);
                resolve(ctrl);
              });
            }),
        )
        .catch((err: unknown) => {
          creating = null;
          throw err;
        });
    }
    return creating;
  }

  async function goTo(target: number, autoplay: boolean): Promise<void> {
    const item = queue[target];
    if (!item) return;
    if (autoplay) openPlayer();
    advanceSeq++;
    index = target;
    embedLoaded = true;
    duration = 0;
    position = 0;
    embedPosAt = performance.now();
    paused = true;
    ytWantPlay = false;
    ytStartingAt = 0;
    endHandled = false;
    ytArmed = false;
    ytEndHandled = false;
    ytEndSeenAt = 0;
    dragging = false;
    render();

    if (item.kind === 'spotify') {
      const url = item.url;
      save('spotify', url);
      save(
        'spotifyQueue',
        queue.filter((q): q is { kind: 'spotify'; url: string } => q.kind === 'spotify').map((q) => q.url),
      );
      save(MUSIC_KIND_KEY, 'spotify');
      ytHolder.classList.remove('prepared');
      ytHolder.hidden = true;
      spotifyHolder.hidden = false;
      if (ytPlayer) ytPlayer.pauseVideo();
      void showNow(`url:${url}`, url, { title: 'Spotify', artist: kindLabel(url) }).then(() => {
        if (currentItem() === item) maybePrefetchRadio();
      });
      const ctrl = await ensureController(url);
      if (controllerUrl !== url) {
        controllerUrl = url;
        ctrl.loadEntity(url);
      }
      if (autoplay) ctrl.play();
      render();
      return;
    }

    const track = item.track;
    revealYtHolder();
    if (controller) controller.pause();
    nowKey = '';
    nowSeq++;
    embedNow = {
      title: track.title,
      artist: track.channel || 'YouTube',
      art: track.thumb || `https://i.ytimg.com/vi/${track.id}/mqdefault.jpg`,
    };
    saveYoutubeQueue();
    render();
    maybePrefetchRadio();
    if (ytPlayer) {
      // Already warmed: call play/cue directly so playback happens inside the
      // click gesture (required by mobile Safari and strict autoplay policies).
      if (autoplay) playYoutubeNow(item);
      else {
        cueYoutube(ytPlayer, track.id);
        if (computedMode() === 'embed') render();
      }
      return;
    }
    ytWantPlay = autoplay;
    const yt = await ensureYtPlayer(track.id, autoplay);
    if (currentItem() !== item) return;
    if (autoplay) {
      playYoutubeNow(item);
    } else {
      cueYoutube(yt, track.id);
      if (computedMode() === 'embed') render();
    }
  }

  function restoreEmbedIfAny(): void {
    const current = currentItem();
    const target = current?.kind === 'spotify' ? current.url : savedEmbedUrl;
    if (!target) {
      render();
      return;
    }
    let i = queue.findIndex((it) => it.kind === 'spotify' && it.url === target);
    if (i === -1) {
      queue.push({ kind: 'spotify', url: target });
      while (queue.length > MAX_QUEUE) queue.shift();
      i = queue.length - 1;
    }
    void goTo(i, false).catch(() => {});
  }

  // --- Bar controls ---
  closeBtn.onclick = () => {
    closePlayer();
  };

  playBtn.onclick = () => {
    const m = computedMode();
    if (m === 'live' && live) {
      const nextPlaying = !live.isPlaying;
      live.progress = livePosition();
      live.polledAt = performance.now();
      live.isPlaying = nextPlaying;
      render();
      pauseEmbed();
      const target = nextPlaying ? '/me/player/play' : '/me/player/pause';
      void liveControl(() => apiFetch(target, { method: 'PUT' }));
      return;
    }
    advanceSeq++;
    const item = currentItem();
    if (isYoutubeItem(item)) {
      if (!ytPlayer) {
        void goTo(index, true).catch(() => {
          setStatus('Could not start playback right now. Check your connection and try again.', false, 8000);
        });
        return;
      }
      if (!paused) {
        userPaused = true;
        ytWantPlay = false;
        ytStartingAt = 0;
        ytPlayer.pauseVideo();
        paused = true;
        embedPosAt = performance.now();
        render();
        return;
      }
      // If the track already reached its end (even if the embed missed sending
      // its ENDED event), Play should move on to the next song in the queue
      // instead of replaying the same track forever.
      const ytState = ytPlayer.getPlayerState?.();
      const nearEnd = duration > 0 && embedPosition() >= duration - 500;
      if (repeat !== 'one' && (ytState === 0 || (nearEnd && (ytState === 2 || ytState === 3 || ytState === 5)))) {
        void skipNextTrack();
        return;
      }
      if (ytFailed.has(item.track.id)) {
        void skipNextTrack();
        return;
      }
      // Synchronous call inside the click gesture: starts/loads immediately.
      playYoutubeNow(item);
      return;
    }
    if (item?.kind === 'spotify') {
      if (controller) controller.togglePlay();
      else {
        void goTo(index, true).catch(() => {
          setStatus('Could not load the Spotify player. Check your connection and try again.', false, 8000);
        });
      }
      return;
    }
    // Nothing loaded yet: start the prefetched free lo-fi mix immediately.
    if (!startStarterNow()) void startStarterStation();
  };

  prevBtn.onclick = () => {
    const m = computedMode();
    if (m === 'live' && live) {
      const pos = livePosition();
      if (pos > 3000) {
        live.progress = 0;
        live.polledAt = performance.now();
        renderTimeline(0, live.duration);
        void liveControl(() => apiFetch('/me/player/seek?position_ms=0', { method: 'PUT' }));
      } else {
        void liveControl(() => apiFetch('/me/player/previous', { method: 'POST' }));
      }
      return;
    }
    advanceSeq++;
    const item = currentItem();
    if (!item) return;
    if (item.kind === 'youtube') {
      if (ytPlayer && embedPosition() > 3000) {
        ytPlayer.seekTo(0, true);
        position = 0;
        embedPosAt = performance.now();
        render();
        return;
      }
      if (index > 0) {
        void goTo(index - 1, true).catch(() => {});
        return;
      }
      if (ytPlayer) {
        ytPlayer.seekTo(0, true);
        position = 0;
        embedPosAt = performance.now();
        render();
      }
      return;
    }
    if (!controller) return;
    if (embedPosition() > 3000) {
      position = 0;
      embedPosAt = performance.now();
      controller.seek(0);
      render();
      return;
    }
    if (!isCollection() && index > 0) {
      void goTo(index - 1, true).catch(() => {});
      return;
    }
    position = 0;
    embedPosAt = performance.now();
    controller.seek(0);
    render();
  };

  nextBtn.onclick = () => {
    const m = computedMode();
    if (m === 'live' && live) {
      void liveControl(() => apiFetch('/me/player/next', { method: 'POST' }));
      return;
    }
    autoSkips = 0;
    void skipNextTrack();
  };

  shuffleBtn.onclick = () => {
    const m = computedMode();
    if (m === 'live' && live) {
      const next = !live.shuffle;
      live.shuffle = next;
      render();
      void liveControl(() => apiFetch(`/me/player/shuffle?state=${next}`, { method: 'PUT' }));
      return;
    }
    shuffle = !shuffle;
    save('spotifyShuffle', shuffle);
    render();
  };

  repeatBtn.onclick = () => {
    const m = computedMode();
    if (m === 'live' && live) {
      const order: RepeatMode[] = ['off', 'context', 'track'];
      const next = order[(order.indexOf(live.repeat) + 1) % order.length];
      live.repeat = next;
      render();
      void liveControl(() => apiFetch(`/me/player/repeat?state=${next}`, { method: 'PUT' }));
      return;
    }
    const order: QueueRepeat[] = ['off', 'all', 'one'];
    repeat = order[(order.indexOf(repeat) + 1) % order.length];
    save('spotifyRepeat', repeat);
    render();
  };

  seek.addEventListener('pointerdown', () => {
    dragging = true;
  });
  seek.addEventListener('input', () => {
    dragging = true;
    const ratio = Number(seek.value) / 1000;
    seek.style.setProperty('--fill', `${(ratio * 100).toFixed(2)}%`);
    const total = computedMode() === 'live' && live ? live.duration : duration;
    if (total > 0) curTime.textContent = fmt(total * ratio);
  });
  seek.addEventListener('change', () => {
    const ratio = Number(seek.value) / 1000;
    dragging = false;
    const m = computedMode();
    if (m === 'live' && live) {
      if (live.duration > 0) {
        const target = Math.min(live.duration, Math.max(0, Math.round(live.duration * ratio)));
        live.progress = target;
        live.polledAt = performance.now();
        renderTimeline(target, live.duration);
        void liveControl(() => apiFetch(`/me/player/seek?position_ms=${target}`, { method: 'PUT' }));
      }
      return;
    }
    if (isLiveDuration(duration)) return;
    advanceSeq++;
    const current = currentItem();
    if (isYoutubeItem(current) && ytPlayer && duration > 0) {
      const seconds = Math.max(0, Math.floor((duration / 1000) * ratio));
      ytPlayer.seekTo(seconds, true);
      position = Math.round(duration * ratio);
      embedPosAt = performance.now();
      render();
      return;
    }
    if (controller && duration > 0) {
      position = Math.round(duration * ratio);
      embedPosAt = performance.now();
      controller.seek(Math.max(0, Math.floor((duration / 1000) * ratio)));
      render();
    }
  });
  const stopDrag = (): void => {
    dragging = false;
  };
  seek.addEventListener('pointerup', stopDrag);
  seek.addEventListener('pointercancel', stopDrag);
  seek.addEventListener('blur', stopDrag);

  connectBtn.onclick = () => {
    if (auth) return;
    if (clientId) void startAuth(clientId);
    else openSetup('Paste your Spotify Client ID below to connect.');
  };

  spLiveBtn.onclick = () => {
    if (auth) {
      disconnectManual();
      return;
    }
    if (clientId) void startAuth(clientId);
    else openSetup('Paste your Spotify Client ID above to connect.');
  };

  spConnect.onclick = () => {
    const id = spClientId.value.trim();
    if (!/^[A-Za-z0-9]{16,64}$/.test(id)) {
      spSetupHint.textContent = 'That Client ID does not look right — copy the Client ID from your Spotify app settings.';
      spClientId.focus();
      return;
    }
    spSetupHint.textContent = SETUP_HINT;
    void startAuth(id);
  };

  spClientId.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      spConnect.click();
    }
  });

  spCopyUri.onclick = async () => {
    const text = redirectUri();
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      const range = document.createRange();
      range.selectNodeContents(spRedirect);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      sel?.removeAllRanges();
    }
    spCopyUri.textContent = copied ? 'Copied!' : 'Select & copy';
    window.setTimeout(() => {
      spCopyUri.textContent = 'Copy';
    }, 1800);
  };

  const loadForm = byId<HTMLFormElement>('sf');
  const urlInput = byId<HTMLInputElement>('su');
  loadForm.onsubmit = (e) => {
    e.preventDefault();
    const url = normalizeSpotifyUrl(urlInput.value);
    if (!url) {
      setStatus('Paste a Spotify playlist, album, track or episode link.', false, 6000);
      return;
    }
    urlInput.value = '';
    cancelStarter();
    if (auth) {
      void playOnSpotify(url);
      return;
    }
    queueGeneration++;
    if (queue.some((it) => it.kind === 'youtube')) queue.length = 0;
    let target = queue.findIndex((it) => it.kind === 'spotify' && it.url === url);
    if (target === -1) {
      queue.push({ kind: 'spotify', url });
      while (queue.length > MAX_QUEUE) queue.shift();
      target = queue.length - 1;
    }
    void goTo(target, true).catch(() => {
      setStatus('Could not load the Spotify player. Check your connection and try again.', false, 8000);
    });
  };

  const searchForm = byId<HTMLFormElement>('qf');
  const searchInput = byId<HTMLInputElement>('sq');
  searchForm.onsubmit = (e) => {
    e.preventDefault();
    const q = searchInput.value.trim();
    if (!q) return;
    void searchMusic(q);
  };
  document.querySelectorAll<HTMLButtonElement>('.sp-chip').forEach((chip) => {
    chip.onclick = () => {
      const q = chip.dataset.q ?? '';
      if (!q) return;
      searchInput.value = q;
      void searchMusic(q);
    };
  });

  document.addEventListener('visibilitychange', () => {
    if (!auth) return;
    if (document.hidden) {
      schedulePoll();
    } else {
      window.clearTimeout(pollTimer);
      if (!polling) void pollLive();
    }
  });
  window.addEventListener('focus', () => {
    if (auth && !document.hidden) nudge(150);
  });

  window.setInterval(() => {
    const m = computedMode();
    if (m === 'live' && live) {
      const pos = livePosition();
      if (!dragging) renderTimeline(pos, live.duration);
      if (live.isPlaying && live.duration > 0 && pos >= live.duration - 400 && !endPinged) {
        endPinged = true;
        schedulePoll(900);
      }
    } else if (m === 'embed' && !dragging) {
      // If playback was requested but the player never started (autoplay policy
      // without an event, stalled embed, etc.), return to a clear Play state.
      if (ytStartingAt && performance.now() - ytStartingAt > 8000 && ytPlayer) {
        const state = ytPlayer.getPlayerState?.();
        const c = ytPlayer.getCurrentTime();
        if (state !== 1 && state !== 3 && !(Number.isFinite(c) && c > 0.5)) {
          ytStartingAt = 0;
          ytWantPlay = false;
          paused = true;
          embedPosAt = performance.now();
          setStatus('Playback did not start — tap Play again to hear the music.', false, 7000);
        }
      }
      let ended = false;
      if (isYoutubeItem(currentItem()) && ytPlayer) {
        const pState = ytPlayer.getPlayerState?.();
        // A video that is playing but never sent BUFFERING/PLAYING can still be
        // armed here once it is demonstrably running.
        if (!ytArmed && pState === 1 && (ytWantPlay || !paused)) armYoutubePlayback();
        // Never read duration/time from a stale ENDED state while the next
        // track is still loading: getDuration() can still return the old value.
        if (ytArmed || pState === 1 || pState === 3 || pState === 2) {
          const d = ytPlayer.getDuration();
          if (Number.isFinite(d) && d > 0) duration = d * 1000;
          const c = ytPlayer.getCurrentTime();
          if (Number.isFinite(c) && c >= 0) {
            position = c * 1000;
            embedPosAt = performance.now();
          }
        }
        // Safety net if ENDED is never delivered or the embed pauses just
        // before the reported duration at the very end: keep the queue moving,
        // but wait long enough to tell a real stop apart from a one-frame
        // transient (buffering, seeking or the start of the next track).
        if (ytArmed && !ytEndHandled && !userPaused) {
          const slack = Math.min(2500, Math.max(1200, duration * 0.01));
          const atEnd = duration > 1000 && position >= duration - slack;
          if (pState === 0 || atEnd) {
            if (!ytEndSeenAt) ytEndSeenAt = performance.now();
            const wait = pState === 0 ? 120 : 900;
            if (performance.now() - ytEndSeenAt >= wait) {
              ended = true;
              handleYoutubeEnd();
            }
          } else {
            ytEndSeenAt = 0;
          }
        }
      }
      if (!ended && duration > 0) renderTimeline(embedPosition(), duration);
    }
  }, 250);

  window.addEventListener('hashchange', () => {
    if (isSpotifyRoute()) openPlayer();
  });

  async function boot(): Promise<void> {
    const restoredYoutube = restoreSavedMusic();
    // First-ever visit straight to the Spotify page reveals the player; an
    // explicit close is remembered even when refreshing on that page.
    if (isSpotifyRoute() && storedPlayerOpen === null) {
      playerOpen = true;
      save(PLAYER_OPEN_KEY, true);
    }
    render();
    if (!clientId && !auth && !spSetup.open) spSetup.open = true;
    await handleRedirect();
    if (auth) {
      startLive();
      return;
    }
    render();
    // Warm a paused YouTube player and prefetch the starter mix before the first
    // tap, so pressing Play never waits on a network round-trip in the gesture.
    warmIdleYoutube();
    if (!starterCacheFresh) void prefetchStarter();
    if (!restoredYoutube && savedEmbedUrl) {
      let i = queue.findIndex((it) => it.kind === 'spotify' && it.url === savedEmbedUrl);
      if (i === -1) {
        queue.push({ kind: 'spotify', url: savedEmbedUrl });
        while (queue.length > MAX_QUEUE) queue.shift();
        i = queue.length - 1;
      }
      void goTo(i, false).catch(() => {});
    } else if (restoredYoutube) {
      maybePrefetchRadio();
    }
  }

  void boot();
}
