import { byId } from '../dom';
import { load, save } from '../storage';

interface NatureTrack {
  id: string;
  theme: string;
  subtitle: string;
}

const NATURE_TRACKS: NatureTrack[] = [
  { id: 'Ejv96a_QwP4', theme: 'Calm Piano & Nature', subtitle: 'Soft piano, forest ambience' },
  { id: 'HZz1j70nXZA', theme: 'Peaceful Instrumental', subtitle: 'Beautiful nature scenery' },
  { id: 'BFTbRCDLWmw', theme: 'The Sounds of Spring', subtitle: 'Flute, harp & violin' },
  { id: 'f1OpMK24K-k', theme: 'Autumn Forest Serenity', subtitle: 'Piano & woodland sounds' },
  { id: 'eKO9BGdQ7Wk', theme: 'Piano & Soft Rain', subtitle: 'Deep sleep & stress relief' },
  { id: '7D4_nwJ6shc', theme: 'Autumn Peace 4K', subtitle: 'Soft piano & forest ambience' },
  { id: 'QR3lp0ptpy8', theme: 'Ocean Waves & Piano', subtitle: 'Calm waves, sleep & focus' },
  { id: 'FP7CFUTwho4', theme: 'Forest Stream & Birds', subtitle: 'Flowing stream & soft piano' },
  { id: 'K1RyBuwG7bs', theme: 'Mountains, Lakes & Rivers', subtitle: 'Cinematic 4K & gentle piano' },
  { id: 'oYoXxPCQsoM', theme: 'Piano & Soft Rain', subtitle: 'Cozy forest window' },
  { id: 'VSgZSrvw9Ko', theme: 'Calming Piano & Rain', subtitle: 'Gentle rain atmosphere' },
  { id: 'Q_pTr66-p-g', theme: 'Piano & Waterfall', subtitle: 'Deep relaxation' },
  { id: 'G6jK0VGbRhY', theme: 'Waterfall & Bird Song', subtitle: 'Nature piano' },
  { id: 'nZH790L9ugM', theme: 'Birds & Water 4K', subtitle: 'Gentle piano, nature sounds' },
  { id: 'SBacM0ENACA', theme: 'Quiet Woods Flute', subtitle: 'Flute music & rain' },
  { id: 'g5BJMt-loGk', theme: 'Canadian Rockies', subtitle: 'Alpine lakes & piano' },
  { id: 'bOGZWXMk97A', theme: 'Autumn Cabin Piano', subtitle: 'Cozy reading & study' },
  { id: 'Bj3SdZCfbk4', theme: 'Rainforest Bird Songs', subtitle: 'Piano & waterfall' },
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
    b.title = `${t.theme} - ${t.subtitle}`;

    const photo = document.createElement('img');
    photo.src = `https://i.ytimg.com/vi/${t.id}/hqdefault.jpg`;
    photo.alt = t.theme;
    photo.loading = 'lazy';

    const title = document.createElement('span');
    title.textContent = t.theme;
    const sub = document.createElement('small');
    sub.textContent = t.subtitle;

    b.append(photo, title, sub);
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

  byId<HTMLFormElement>('qf').onsubmit = (e) => {
    e.preventDefault();
    const q = byId<HTMLInputElement>('sq').value.trim();
    if (!q) return;
    window.open(`https://open.spotify.com/search/${encodeURIComponent(q)}`, '_blank', 'noopener,noreferrer');
  };
}
