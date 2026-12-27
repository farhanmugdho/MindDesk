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
</header>
<main>
  <div id="home" class="page">
    <a class="tile" href="#timer"><em>Productivity</em><img alt="" src="/tiles/timer.jpg" /><b>Focus Timer</b><small>Stay focused and get more done.</small></a>
    <a class="tile" href="#todo"><em>Organize</em><img alt="" src="/tiles/todo.jpg" /><b>To-Do List</b><small>Plan your day with ease.</small></a>
    <a class="tile" href="#music"><em>Entertainment</em><img alt="" src="/tiles/music.jpg" /><b>Music Player</b><small>Listen to your favorite music.</small></a>
    <a class="tile" href="#slides"><em>Study</em><img alt="" src="/tiles/slides.jpg" /><b>Classroom Slides</b><small>Access your lecture slides.</small></a>
    <a class="tile" href="#note"><em>Notes</em><img alt="" src="/tiles/note.jpg" /><b>Notes</b><small>Capture your thoughts.</small></a>
    <a class="tile" href="#ai"><em>AI Assistant</em><img alt="" src="/tiles/ai.jpg" /><b>AI Assistant</b><small>Get help, anytime.</small></a>
  </div>

  <section id="timer" class="page" hidden>
    <div class="back-row"><a class="back" href="#home">← Back</a></div>
    <h2>Focus Timer</h2>
    <button id="dial" aria-label="Start or pause timer"><b></b></button>
    <div id="time">00:00:00.00</div>
    <p id="state">Tap the clock to start</p>
    <div class="row" style="justify-content:center;margin-top:10px">
      <button id="stop" type="button">Stop</button>
      <button id="reset" type="button">Reset</button>
    </div>
  </section>

      <section id="todo" class="page" hidden>
    <a class="back" href="#home">&#8592; Back</a>
    <h2>My Plans</h2>
    <button id="addTask" class="add-square" type="button">+Add</button>
    <div id="todoComposer" class="composer" hidden>
      <label class="composer-label" for="todoText">Write your plan</label>
      <textarea id="todoText" class="composer-area" placeholder="Write today's plan..."></textarea>
      <div class="row" style="margin:10px 0 0">
        <button id="saveTodo" type="button">Save</button>
        <button id="cancelTodo" type="button">Cancel</button>
      </div>
    </div>
    <ul id="list"></ul>
  </section>

  <section id="music" class="page" hidden>
    <a class="back" href="#home">← Back</a>
    <h2>Music</h2>
    <div class="tool-grid">
      <a class="tool-card" href="#nature"><i style="background:#2f6b4f">🌿</i><span>Natural Sounds</span><small>Calming nature tunes</small></a>
      <a class="tool-card" href="#spotify"><i style="background:#1db954">♫</i><span>Spotify</span><small>Your playlists & songs</small></a>
    </div>
  </section>

  <section id="nature" class="page" hidden>
    <div class="back-row">
      <a class="back" href="#home">← Back</a>
      <a href="#music">Music tools</a>
    </div>
    <h2>Natural Sounds</h2>
    <p><small>Click a sound to play calming nature tunes, or search Google for more.</small></p>
    <div class="tool-grid">
      <button class="tool-card" data-s="birds" type="button"><i style="background:#f0c45a">🐦</i><span>Birds</span><small>Morning chirps</small></button>
      <button class="tool-card" data-s="rain" type="button"><i style="background:#5aa7d6">🌧️</i><span>Rain</span><small>Soft rainfall</small></button>
      <button class="tool-card" data-s="stream" type="button"><i style="background:#4fb3a2">💧</i><span>Stream</span><small>Flowing water</small></button>
      <button class="tool-card" data-s="fire" type="button"><i style="background:#e07a3f">🔥</i><span>Fireplace</span><small>Warm crackle</small></button>
    </div>
    <label style="display:block;margin-top:16px">Volume <input id="vol" type="range" min="0" max="1" step=".05" value=".5" /></label>
    <form id="gf" class="row" style="margin-top:16px"><input id="gq" placeholder="Find calming nature tunes on Google" value="calming natural sounds for study" /><button type="submit">Search Google</button></form>
    <a id="gl" href="https://www.google.com/search?q=calming+natural+sounds+for+study" target="_blank" rel="noopener noreferrer"><small>Open Google nature sounds ↗</small></a>
  </section>

  <section id="spotify" class="page" hidden>
    <div class="back-row">
      <a class="back" href="#home">← Back</a>
      <a href="#music">Music tools</a>
    </div>
    <h2>Spotify</h2>
    <p><small>Search for different songs on Spotify, or paste a link to play here.</small></p>
    <form id="qf" class="row"><input id="sq" placeholder="Search songs, artists or playlists on Spotify" /><button type="submit">Find songs</button></form>
    <div class="row"><a class="chip" href="https://open.spotify.com/search/lofi%20study" target="_blank" rel="noopener noreferrer">Lo-fi study</a><a class="chip" href="https://open.spotify.com/search/calm" target="_blank" rel="noopener noreferrer">Calm</a><a class="chip" href="https://open.spotify.com/search/focus" target="_blank" rel="noopener noreferrer">Focus</a><a class="chip" href="https://open.spotify.com/search/nature%20sounds" target="_blank" rel="noopener noreferrer">Nature sounds</a></div>
    <form id="sf" class="row"><input id="su" placeholder="Paste a Spotify playlist, album, or track link" required /><button type="submit">Load player</button></form>
    <small>Log in to Spotify in this browser to hear full tracks.</small>
    <div id="player"></div>
  </section>

  <section id="slides" class="page" hidden>
    <a class="back" href="#home">← Back</a>
    <h2>Classroom Slides</h2>
    <label class="btn">+ Add<input id="add" type="file" accept=".pdf,.pptx,.txt" multiple hidden /></label>
    <ul id="files"></ul>
  </section>

    <section id="note" class="page" hidden>
    <a class="back" href="#home">&#8592; Back</a>
    <h2>Notes</h2>
    <button id="addNote" class="add-square" type="button">+Add</button>
    <div id="noteComposer" class="composer" hidden>
      <label class="composer-label" for="noteText">Write your note</label>
      <textarea id="noteText" class="composer-area" placeholder="Write a note..."></textarea>
      <div class="row" style="margin:10px 0 0; align-items:center">
        <input id="noteFile" type="file" accept="application/pdf,.pdf" />
        <button id="saveNote" type="button">Save</button>
        <button id="cancelNote" type="button">Cancel</button>
      </div>
      <small class="composer-help">You can save text, a PDF from your desktop, or both.</small>
    </div>
    <ul id="noteList"></ul>
  </section>

  <section id="ai" class="page" hidden>
    <a class="back" href="#home">← Back</a>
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

const route = (): void => {
  const raw = location.hash.slice(1) || 'home';
  const id = (document.getElementById(raw) ? raw : 'home') as PageId;
  document.querySelectorAll<HTMLElement>('.page').forEach((x) => {
    x.hidden = x.id !== id;
  });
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
