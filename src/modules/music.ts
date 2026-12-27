import { byId } from '../dom';
import { load, save } from '../storage';

interface NatureTrack {
  id: string;
  title: string;
  subtitle: string;
  color: string;
  icon: string;
}

const NATURE_TRACKS: NatureTrack[] = [
  { id: 'Ejv96a_QwP4', title: 'Calm Piano & Nature', subtitle: 'Soft piano, forest ambience', color: '#2f6b4f', icon: '🎹' },
  { id: 'HZz1j70nXZA', title: 'Peaceful Instrumental', subtitle: 'Beautiful nature scenery', color: '#5aa7d6', icon: '🌿' },
  { id: 'BFTbRCDLWmw', title: 'The Sounds of Spring', subtitle: 'Tim Janis · flute, harp & violin', color: '#4fb3a2', icon: '🌸' },
  { id: 'f1OpMK24K-k', title: 'Autumn Forest Serenity', subtitle: 'Piano & woodland sounds', color: '#e07a3f', icon: '🍂' },
  { id: 'crUIUFkkhc4', title: 'November Woodland', subtitle: 'Quiet piano melodies', color: '#7d5ba6', icon: '🌲' },
  { id: 'G0PX3Ir6QOU', title: 'November Forest Ambience', subtitle: 'Relaxing piano in 4K', color: '#c48b3b', icon: '🍁' },
];

function embedSpotify(url: string): boolean {
  const m = url.match(/spotify\.com\/(?:intl-\w+\/)?(playlist|album|track)\/(\w+)/);
  if (!m) return false;
  const f = document.createElement('iframe');
  f.src = `https://open.spotify.com/embed/${m[1]}/${m[2]}`;
  f.allow = 'autoplay; encrypted-media';
  byId('player').replaceChildren(f);
  save('spotify', url);
  return true;
}

export function initMusic(): void {
  const grid = byId<HTMLDivElement>('natureGrid');
  const frame = byId<HTMLIFrameElement>('naturePlayer');
  const openLink = byId<HTMLAnchorElement>('natureOpen');

  const cards = NATURE_TRACKS.map((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tool-card nature-card';
    b.dataset.v = t.id;
    const icon = document.createElement('i');
    icon.style.background = t.color;
    icon.textContent = t.icon;
    const title = document.createElement('span');
    title.textContent = t.title;
    const sub = document.createElement('small');
    sub.textContent = t.subtitle;
    b.append(icon, title, sub);
    return b;
  });
  grid.replaceChildren(...cards);

  const playTrack = (id: string): void => {
    frame.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;
    openLink.href = `https://www.youtube.com/watch?v=${id}`;
    cards.forEach((c) => c.classList.toggle('on', c.dataset.v === id));
    save('natureTrack', id);
  };

  cards.forEach((c) => {
    c.onclick = () => {
      if (c.dataset.v) playTrack(c.dataset.v);
    };
  });

  const saved = load<string>('natureTrack', '');
  playTrack(NATURE_TRACKS.some((t) => t.id === saved) ? saved : NATURE_TRACKS[0].id);

  embedSpotify(load<string>('spotify', ''));

  byId<HTMLFormElement>('sf').onsubmit = (e) => {
    e.preventDefault();
    if (!embedSpotify(byId<HTMLInputElement>('su').value)) {
      alert('Paste a Spotify playlist, album or track link.');
    }
  };

  const gq = byId<HTMLInputElement>('gq');
  const gl = byId<HTMLAnchorElement>('gl');
  const googleUrl = (q: string): string =>
    `https://www.google.com/search?q=${encodeURIComponent(q.trim() || 'beautiful relaxing nature music')}`;
  gq.oninput = () => { gl.href = googleUrl(gq.value); };
  byId<HTMLFormElement>('gf').onsubmit = (e) => {
    e.preventDefault();
    window.open(googleUrl(gq.value), '_blank', 'noopener,noreferrer');
  };

  byId<HTMLFormElement>('qf').onsubmit = (e) => {
    e.preventDefault();
    const q = byId<HTMLInputElement>('sq').value.trim();
    if (!q) return;
    window.open(`https://open.spotify.com/search/${encodeURIComponent(q)}`, '_blank', 'noopener,noreferrer');
  };
}
