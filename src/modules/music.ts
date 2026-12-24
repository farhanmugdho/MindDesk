import { byId } from '../dom';
import { load, save } from '../storage';
import type { MusicTab, SoundKind } from '../types';

let ac: AudioContext | undefined;
let gain: GainNode | undefined;
let src: AudioBufferSourceNode | undefined;
let timer: number | undefined;
let now: SoundKind | null = null;

function quiet(): void {
  if (timer !== undefined) window.clearInterval(timer);
  timer = undefined;
  if (src) {
    try {
      src.stop();
    } catch {
      // already stopped
    }
    src = undefined;
  }
  now = null;
  document.querySelectorAll<HTMLButtonElement>('[data-s]').forEach((b) => b.classList.remove('on'));
}

function blip(f: number, to: number, d: number, v: number): void {
  if (!ac || !gain) return;
  const o = ac.createOscillator();
  const g = ac.createGain();
  const t = ac.currentTime;
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + d);
  o.connect(g).connect(gain);
  o.start(t);
  o.stop(t + d);
}

const filterSettings: Record<SoundKind, { freq: number; type: BiquadFilterType; level: number }> = {
  birds: { freq: 300, type: 'lowpass', level: 0.15 },
  rain: { freq: 2500, type: 'lowpass', level: 0.8 },
  stream: { freq: 900, type: 'bandpass', level: 0.8 },
  fire: { freq: 250, type: 'lowpass', level: 0.8 },
};

function play(kind: SoundKind): void {
  ac ??= new AudioContext();
  void ac.resume();
  if (!gain) {
    gain = ac.createGain();
    gain.connect(ac.destination);
  }
  gain.gain.value = Number(byId<HTMLInputElement>('vol').value);

  const buf = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate);
  const data = buf.getChannelData(0);
  let l = 0;
  for (let i = 0; i < data.length; i++) {
    const w = Math.random() * 2 - 1;
    l = (l + 0.02 * w) / 1.02;
    data[i] = kind === 'rain' ? w * 0.25 : l * 3;
  }

  src = ac.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const filter = ac.createBiquadFilter();
  const cfg = filterSettings[kind];
  filter.frequency.value = cfg.freq;
  filter.type = cfg.type;
  const g = ac.createGain();
  g.gain.value = cfg.level;
  src.connect(filter).connect(g).connect(gain);
  src.start();

  if (kind === 'birds') {
    timer = window.setInterval(() => {
      const a = 2500 + Math.random() * 2000;
      for (let i = 0; i < 3; i++) {
        window.setTimeout(() => {
          if (now === 'birds') blip(a, a * 1.4, 0.09, 0.2);
        }, i * 130);
      }
    }, 1400);
  }

  if (kind === 'fire') {
    timer = window.setInterval(() => {
      if (Math.random() < 0.4) blip(900 + Math.random() * 2000, 100, 0.03, 0.3);
    }, 90);
  }
}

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
  const vol = byId<HTMLInputElement>('vol');
  const player = byId('player');
  const yp = byId('yp');
  const tabs = document.querySelectorAll<HTMLButtonElement>('#tabs button');

  document.querySelectorAll<HTMLButtonElement>('[data-s]').forEach((b) => {
    b.onclick = () => {
      const kind = b.dataset.s as SoundKind;
      const was = now;
      quiet();
      if (kind !== was) {
        now = kind;
        b.classList.add('on');
        play(kind);
      }
    };
  });

  vol.oninput = () => {
    if (gain) gain.gain.value = Number(vol.value);
  };

  tabs.forEach((b) => {
    b.onclick = () => {
      quiet();
      player.replaceChildren();
      yp.replaceChildren();
      tabs.forEach((x) => x.classList.toggle('on', x === b));
      (['asmr', 'spot', 'yt'] as MusicTab[]).forEach((id) => {
        byId(id).hidden = id !== b.dataset.t;
      });
      if (b.dataset.t === 'spot') embedSpotify(load<string>('spotify', ''));
    };
  });

  byId<HTMLFormElement>('yf').onsubmit = (e) => {
    e.preventDefault();
    const u = byId<HTMLInputElement>('yu').value;
    const v = u.match(/(?:v=|youtu\.be\/|shorts\/)([\w-]{11})/);
    const l = u.match(/list=([\w-]+)/);
    if (!v && !l) {
      alert('Paste a YouTube video or playlist link.');
      return;
    }
    const f = document.createElement('iframe');
    f.src = `https://www.youtube.com/embed/${v ? `${v[1]}?autoplay=1` : `videoseries?list=${l![1]}`}`;
    f.allow = 'autoplay; encrypted-media';
    f.referrerPolicy = 'strict-origin-when-cross-origin';
    f.style.cssText = 'width:220px;height:200px';
    yp.replaceChildren(f);
  };

  embedSpotify(load<string>('spotify', ''));

  byId<HTMLFormElement>('sf').onsubmit = (e) => {
    e.preventDefault();
    if (!embedSpotify(byId<HTMLInputElement>('su').value)) {
      alert('Paste a Spotify playlist, album or track link.');
    }
  };
}
