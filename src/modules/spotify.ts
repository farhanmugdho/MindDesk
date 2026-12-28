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

declare global {
  interface Window {
    onSpotifyIframeApiReady?: (api: IFrameAPI) => void;
  }
}

const URL_RE =
  /^(?:https?:\/\/)?(?:open\.)?spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(track|album|playlist|artist|episode|show)\/([A-Za-z0-9]+)/i;
const URI_RE = /^spotify:(track|album|playlist|artist|episode|show):([A-Za-z0-9]+)$/i;
const MAX_QUEUE = 30;

/** Bar heights (%) for the waveform, matching the static mini-player design. */
const WAVE = [
  34, 58, 42, 66, 50, 74, 40, 62, 48, 80, 56, 44, 70, 52, 86, 60, 46, 74, 54, 92, 66, 50, 82, 58, 44,
  72, 96, 62, 48, 78, 56, 88, 52, 68, 42, 76, 60, 90, 54, 70, 46, 82, 64, 50, 74, 58, 86, 44,
];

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

export function initSpotify(): void {
  const bar = byId('miniPlayer');
  const wave = byId('mpWave');
  const seek = byId<HTMLInputElement>('mpSeek');
  const playBtn = byId<HTMLButtonElement>('mpPlay');
  const prevBtn = byId<HTMLButtonElement>('mpPrev');
  const nextBtn = byId<HTMLButtonElement>('mpNext');
  const shuffleBtn = byId<HTMLButtonElement>('mpShuffle');
  const repeatBtn = byId<HTMLButtonElement>('mpRepeat');
  const nowTitle = byId('mpTitle');
  const nowArtist = byId('mpArtist');
  const nowArt = byId<HTMLImageElement>('mpArt');

  wave.replaceChildren(
    ...WAVE.map((h, i) => {
      const barEl = document.createElement('i');
      barEl.style.setProperty('--h', `${h}%`);
      barEl.style.animationDuration = `${700 + ((i * 53) % 600)}ms`;
      barEl.style.animationDelay = `-${(i * 173) % 900}ms`;
      return barEl;
    }),
  );

  const queue: string[] = [];
  const storedQueue = load<unknown>('spotifyQueue', []);
  if (Array.isArray(storedQueue)) {
    for (const value of storedQueue) {
      if (typeof value !== 'string') continue;
      const url = normalizeSpotifyUrl(value);
      if (url && !queue.includes(url)) queue.push(url);
    }
    while (queue.length > MAX_QUEUE) queue.shift();
  }

  let index = -1;
  let currentUrl = '';
  let controllerUrl = '';
  let controller: EmbedController | null = null;
  let creating: Promise<EmbedController> | null = null;
  let duration = 0;
  let position = 0;
  let paused = true;
  let endHandled = false;
  let dragging = false;
  let shuffle = load<boolean>('spotifyShuffle', false) === true;
  let repeat = load<boolean>('spotifyRepeat', false) === true;
  let nowKey = '';
  let nowSeq = 0;

  const isCollection = (): boolean => {
    const kind = kindOf(currentUrl);
    return kind !== 'track' && kind !== 'episode';
  };

  const setNow = (title: string, artist: string, art: string): void => {
    nowTitle.textContent = title;
    nowArtist.textContent = artist;
    nowArtist.hidden = !artist;
    if (art) {
      nowArt.src = art;
      nowArt.alt = title ? `${title} cover` : '';
      nowArt.hidden = false;
    } else {
      nowArt.hidden = true;
      nowArt.removeAttribute('src');
      nowArt.alt = '';
    }
  };

  const showNow = async (
    key: string,
    url: string | null,
    fallback?: { title: string; artist?: string },
  ): Promise<void> => {
    if (key === nowKey) return;
    nowKey = key;
    const seq = ++nowSeq;
    const cached = url ? metaCache.get(url) : undefined;
    if (cached) {
      setNow(cached.title, cached.artist || (url ? kindLabel(url) : ''), cached.art);
      return;
    }
    if (fallback) setNow(fallback.title, fallback.artist ?? '', '');
    if (!url) return;
    const meta = await fetchMeta(url);
    if (seq !== nowSeq || !meta) return;
    setNow(meta.title, meta.artist || kindLabel(url), meta.art);
  };

  const showPlayingUri = (uri: unknown): void => {
    if (typeof uri !== 'string') return;
    const m = uri.match(/^spotify:(track|episode):([A-Za-z0-9]+)$/);
    if (!m) return;
    void showNow(`uri:${uri}`, `https://open.spotify.com/${m[1]}/${m[2]}`);
  };

  const fmt = (ms: number): string => {
    const total = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  };

  const updateButtons = (): void => {
    const collection = isCollection();
    shuffleBtn.disabled = collection || queue.length < 2;
    shuffleBtn.setAttribute('aria-pressed', String(shuffle));
    shuffleBtn.title = shuffleBtn.disabled ? 'Open 2 or more Spotify links to shuffle' : 'Shuffle opened Spotify links';
    repeatBtn.setAttribute('aria-pressed', String(repeat));
    repeatBtn.title = repeat ? 'Repeat on' : 'Repeat off';
    const canNext = collection || repeat || (shuffle && queue.length > 1) || index < queue.length - 1;
    nextBtn.disabled = !canNext;
    nextBtn.title = canNext ? 'Next' : 'Open another Spotify link or turn on repeat';
  };

  const render = (): void => {
    const ratio = duration > 0 ? Math.min(1, Math.max(0, position / duration)) : 0;
    if (!dragging) {
      seek.value = String(Math.round(ratio * 1000));
      seek.style.setProperty('--fill', `${(ratio * 100).toFixed(2)}%`);
    }
    seek.setAttribute('aria-valuetext', `${fmt(position)} of ${fmt(duration)}`);
    bar.classList.toggle('playing', !paused);
    playBtn.setAttribute('aria-label', paused ? 'Play' : 'Pause');
    playBtn.title = paused ? 'Play' : 'Pause';
    updateButtons();
  };

  const replay = (): void => {
    if (!controller) return;
    if (isCollection()) {
      controller.loadEntity(currentUrl);
      controller.play();
    } else {
      controller.seek(0);
      controller.play();
    }
  };

  const bind = (ctrl: EmbedController): void => {
    ctrl.addListener('playback_started', (e) => {
      showPlayingUri(e.data?.playingURI);
    });
    ctrl.addListener('playback_update', (e) => {
      const d = e.data ?? {};
      const wasPaused = paused;
      if (typeof d.duration === 'number') duration = d.duration;
      if (typeof d.position === 'number') position = d.position;
      if (typeof d.isPaused === 'boolean') paused = d.isPaused;
      showPlayingUri(d.playingURI);
      const atEnd = duration > 0 && position >= duration - 700;
      if (!paused || !atEnd) endHandled = false;
      if (repeat && !wasPaused && paused && atEnd && !endHandled) {
        endHandled = true;
        replay();
      }
      render();
    });
    ctrl.addListener('playback_error', () => {
      paused = true;
      render();
    });
  };

  const ensureController = (url: string): Promise<EmbedController> => {
    if (controller) return Promise.resolve(controller);
    if (!creating) {
      creating = loadIframeApi()
        .then(
          (api) =>
            new Promise<EmbedController>((resolve) => {
              const holder = byId('player');
              controllerUrl = url;
              api.createController(holder, { url, width: '100%', height: 352 }, (ctrl) => {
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
  };

  const goTo = async (target: number, autoplay: boolean): Promise<void> => {
    if (target < 0 || target >= queue.length) return;
    index = target;
    currentUrl = queue[target];
    save('spotify', currentUrl);
    save('spotifyQueue', queue);
    duration = 0;
    position = 0;
    paused = true;
    endHandled = false;
    dragging = false;
    bar.hidden = false;
    render();
    void showNow(`url:${currentUrl}`, currentUrl, { title: 'Spotify', artist: kindLabel(currentUrl) });
    try {
      const ctrl = await ensureController(currentUrl);
      if (controllerUrl !== currentUrl) {
        controllerUrl = currentUrl;
        ctrl.loadEntity(currentUrl);
      }
      if (autoplay) ctrl.play();
    } catch (err) {
      throw err;
    }
  };

  playBtn.onclick = () => {
    controller?.togglePlay();
  };

  prevBtn.onclick = () => {
    if (!controller) return;
    if (position > 3000) {
      position = 0;
      controller.seek(0);
      render();
      return;
    }
    if (!isCollection() && index > 0) {
      void goTo(index - 1, true).catch(() => {});
      return;
    }
    position = 0;
    controller.seek(0);
    render();
  };

  nextBtn.onclick = () => {
    if (!controller) return;
    if (isCollection()) {
      if (duration > 0) {
        // Let Spotify advance inside the playlist/album by jumping to the end of this track.
        controller.seek(Math.max(0, Math.floor(duration / 1000) - 1));
        controller.play();
      }
      return;
    }
    if (shuffle && queue.length > 1) {
      let pick = index;
      while (pick === index) pick = Math.floor(Math.random() * queue.length);
      void goTo(pick, true).catch(() => {});
      return;
    }
    if (index < queue.length - 1) {
      void goTo(index + 1, true).catch(() => {});
      return;
    }
    if (repeat) void goTo(0, true).catch(() => {});
  };

  shuffleBtn.onclick = () => {
    shuffle = !shuffle;
    save('spotifyShuffle', shuffle);
    render();
  };

  repeatBtn.onclick = () => {
    repeat = !repeat;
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
  });
  seek.addEventListener('change', () => {
    const ratio = Number(seek.value) / 1000;
    dragging = false;
    if (controller && duration > 0) {
      position = Math.round(duration * ratio);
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

  const loadForm = byId<HTMLFormElement>('sf');
  const urlInput = byId<HTMLInputElement>('su');
  loadForm.onsubmit = (e) => {
    e.preventDefault();
    const url = normalizeSpotifyUrl(urlInput.value);
    if (!url) {
      alert('Paste a Spotify playlist, album or track link.');
      return;
    }
    let target = queue.indexOf(url);
    if (target === -1) {
      queue.push(url);
      while (queue.length > MAX_QUEUE) queue.shift();
      target = queue.length - 1;
    }
    urlInput.value = '';
    void goTo(target, true).catch(() => {
      alert('Could not load the Spotify player. Check your connection and try again.');
    });
  };

  const searchForm = byId<HTMLFormElement>('qf');
  searchForm.onsubmit = (e) => {
    e.preventDefault();
    const q = byId<HTMLInputElement>('sq').value.trim();
    if (!q) return;
    window.open(`https://open.spotify.com/search/${encodeURIComponent(q)}`, '_blank', 'noopener,noreferrer');
  };

  const saved = normalizeSpotifyUrl(load<string>('spotify', ''));
  if (saved) {
    let i = queue.indexOf(saved);
    if (i === -1) {
      queue.push(saved);
      while (queue.length > MAX_QUEUE) queue.shift();
      i = queue.length - 1;
    }
    void goTo(i, false).catch(() => {});
  } else {
    render();
  }
}
