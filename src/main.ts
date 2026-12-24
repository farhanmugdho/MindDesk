import './styles.css';
import { byId } from './dom';
import { load, save } from './storage';
import { initAI } from './modules/ai';
import { initMusic } from './modules/music';
import { initNotes } from './modules/notes';
import { initSlides } from './modules/slides';
import { initTimer } from './modules/timer';
import { initTodos } from './modules/todo';
import type { PageId, Theme } from './types';

const app = byId('app');
app.innerHTML = `
<header id="hero">
  <nav>
    <b>MindDesk</b>
    <div class="row" style="margin:0">
      <select id="theme" aria-label="Theme">
        <option value="night">Night Desk</option>
        <option value="rain">Rainy Blue</option>
        <option value="forest">Forest</option>
        <option value="paper">Paper (light)</option>
      </select>
      <button id="change-cover" type="button">Change cover</button>
      <input id="file" type="file" accept="image/*" hidden />
    </div>
  </nav>
  <div><h1 id="hi"></h1><p>Lamp on. One task at a time.</p></div>
</header>
<main>
  <div id="home" class="page">
    <a class="tile" href="#timer"><i style="background:#ff6b00">⏱️</i>Focus Timer</a>
    <a class="tile" href="#todo"><i style="background:#f4f2ee">✅</i>To-Do List</a>
    <a class="tile" href="#music"><i style="background:#333">🎵</i>Music Player</a>
    <a class="tile" href="#slides"><i style="background:#168a4a">👨‍🏫</i>Classroom Slides</a>
    <a class="tile" href="#note"><i style="background:#fff">📝</i>Notes</a>
    <a class="tile" href="#ai"><i style="background:#3b1d80">🤖</i>AI Assistant</a>
  </div>

  <section id="timer" class="page" hidden>
    <a href="#home">← Home</a>
    <h2>Focus Timer</h2>
    <button id="dial" aria-label="Start or pause timer"><b></b></button>
    <div id="time">00:00:00</div>
    <p id="state">Tap the clock to start</p>
    <button id="reset" type="button">Reset</button>
  </section>

  <section id="todo" class="page" hidden>
    <a href="#home">← Home</a>
    <h2>My Plans</h2>
    <form id="tf" class="row"><input id="ti" placeholder="Add a task" required /><button type="submit">Add</button></form>
    <ul id="list"></ul>
  </section>

  <section id="music" class="page" hidden>
    <a href="#home">← Home</a>
    <h2>Music Player</h2>
    <div class="row" id="tabs">
      <button data-t="asmr" class="on" type="button">Nature sounds</button>
      <button data-t="spot" type="button">Spotify</button>
      <button data-t="yt" type="button">YouTube</button>
    </div>
    <div id="asmr">
      <div class="row">
        <button data-s="birds" type="button">Birds</button>
        <button data-s="rain" type="button">Rain</button>
        <button data-s="stream" type="button">Stream</button>
        <button data-s="fire" type="button">Fireplace</button>
      </div>
      <label>Volume <input id="vol" type="range" min="0" max="1" step=".05" value=".5" /></label>
    </div>
    <div id="spot" hidden>
      <form id="sf" class="row"><input id="su" placeholder="Paste a Spotify playlist link" required /><button type="submit">Load</button></form>
      <small>Log in to Spotify in this browser to hear full tracks.</small>
      <div id="player"></div>
    </div>
    <div id="yt" hidden>
      <form id="yf" class="row"><input id="yu" placeholder="Paste a YouTube link" required /><button type="submit">Play</button></form>
      <div id="yp"></div>
    </div>
  </section>

  <section id="slides" class="page" hidden>
    <a href="#home">← Home</a>
    <h2>Classroom Slides</h2>
    <label class="btn">+ Add<input id="add" type="file" accept=".pdf,.pptx,.txt" multiple hidden /></label>
    <ul id="files"></ul>
  </section>

  <section id="note" class="page" hidden>
    <a href="#home">← Home</a>
    <h2>Notes</h2>
    <div class="row">
      <button id="new" type="button">+ Add</button>
      <select id="notes" aria-label="Note"></select>
      <button id="del" type="button">Delete</button>
    </div>
    <div class="row"><input id="nt" placeholder="Title" /></div>
    <textarea id="nb" placeholder="Write your note"></textarea>
  </section>

  <section id="ai" class="page" hidden>
    <a href="#home">← Home</a>
    <h2>AI Assistant</h2>
    <div class="row"><select id="ctx" aria-label="Slide to use"></select></div>
    <div id="chat"><p><small>Pick a slide, then ask me to summarize or explain it.</small></p></div>
    <form id="cf" class="row"><input id="ci" placeholder="Ask about your topic" required /><button type="submit">Ask</button></form>
  </section>
</main>`;

const COVER = "url('/cover.jpg')";
const setCover = (url?: string): void => {
  byId('hero').style.setProperty('--cover', url ? `url(${url})` : COVER);
};
setCover(load<string | null>('cover', null) ?? undefined);

const themeSelect = byId<HTMLSelectElement>('theme');
const setTheme = (t: Theme): void => {
  document.documentElement.dataset.t = t;
  themeSelect.value = t;
  save('theme', t);
};
setTheme(load<Theme>('theme', 'night'));
themeSelect.onchange = () => setTheme(themeSelect.value as Theme);

const fileInput = byId<HTMLInputElement>('file');
byId<HTMLButtonElement>('change-cover').onclick = () => fileInput.click();
fileInput.onchange = () => {
  const f = fileInput.files?.[0];
  if (!f) return;
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string') {
      setCover(reader.result);
      save('cover', reader.result);
    }
  };
  reader.readAsDataURL(f);
};

const h = new Date().getHours();
byId('hi').textContent =
  h < 5 ? 'Still up?' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';

const route = (): void => {
  const id = (location.hash.slice(1) || 'home') as PageId;
  document.querySelectorAll<HTMLElement>('.page').forEach((x) => {
    x.hidden = x.id !== id;
  });
  byId('hero').style.minHeight = id === 'home' ? '58vh' : '28vh';
  window.scrollTo(0, 0);
};
window.onhashchange = route;
route();

initTimer();
initTodos();
initNotes();
initMusic();
initSlides();
initAI();
