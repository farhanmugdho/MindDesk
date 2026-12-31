import './styles.css';
import { byId } from './dom';
import { load, save } from './storage';
import { initAI } from './modules/ai';
import { initMusic } from './modules/music';
import { initNotes } from './modules/notes';
import { initSlides } from './modules/slides';
import { initSpotify } from './modules/spotify';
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
        <option value="dark">Dark</option>
        <option value="white">White</option>
      </select>
    </div>
  </nav>
</header>
<div id="miniPlayer" class="mini-player" data-mode="connect" role="region" aria-label="Spotify player">
  <div class="mp-now">
    <img id="mpArt" class="mp-art" alt="" hidden />
    <div class="mp-meta">
      <strong id="mpTitle" class="mp-title">Spotify</strong>
      <span id="mpArtist" class="mp-artist">Connect to see what you're listening to</span>
    </div>
    <span id="mpDevice" class="mp-device" hidden></span>
    <button id="mpConnect" class="mp-pill" type="button">Connect Spotify</button>
    <button id="mpClose" class="mp-close" type="button" aria-label="Hide music player" title="Hide music player">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.3 5.71 12 12l6.3 6.29-1.41 1.42L10.59 13.4 4.3 19.7 2.89 18.3 9.17 12 2.89 5.7 4.3 4.29l6.29 6.3 6.3-6.3z"/></svg>
    </button>
  </div>
  <p id="mpStatus" class="mp-status" role="status" hidden></p>
  <div class="mp-body">
    <div id="mpWave" class="mp-wave" aria-hidden="true"></div>
    <div class="mp-timeline">
      <span id="mpCur" class="mp-time" aria-hidden="true">0:00</span>
      <input id="mpSeek" class="mp-seek" type="range" min="0" max="1000" step="1" value="0" aria-label="Playback position" />
      <span id="mpDur" class="mp-time" aria-hidden="true">0:00</span>
    </div>
    <div class="mp-controls">
      <button id="mpShuffle" class="mp-btn" type="button" aria-label="Shuffle" title="Shuffle" aria-pressed="false">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.59 9.17 5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/></svg>
      </button>
      <button id="mpPrev" class="mp-btn" type="button" aria-label="Previous or restart" title="Previous / restart">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6h2v12H6zm3.5 6 8.5 6V6z"/></svg>
      </button>
      <button id="mpPlay" class="mp-play" type="button" aria-label="Play" title="Play">
        <svg class="ic-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>
        <svg class="ic-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>
      </button>
      <button id="mpNext" class="mp-btn" type="button" aria-label="Next" title="Next">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>
      </button>
      <button id="mpRepeat" class="mp-btn mp-repeat" type="button" aria-label="Repeat" title="Repeat" aria-pressed="false">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/></svg>
        <span class="mp-one" aria-hidden="true">1</span>
      </button>
    </div>
  </div>
</div>
<main>
  <div id="home" class="page">
    <a class="tile" href="#timer"><img alt="" src="/tiles/timer.jpg" /><b>Focus Timer</b><small>Stay focused and get more done.</small></a>
    <a class="tile" href="#todo"><img alt="" src="/tiles/todo.jpg" /><b>To-Do List</b><small>Plan your day with ease.</small></a>
    <a class="tile" href="#music"><img alt="" src="/tiles/music.jpg" /><b>Music Player</b><small>Listen to your favorite music.</small></a>
    <a class="tile" href="#slides"><img alt="" src="/tiles/slides.jpg" /><b>Classroom Slides</b><small>Access your lecture slides.</small></a>
    <a class="tile" href="#note"><img alt="" src="/tiles/note.jpg" /><b>Notes</b><small>Capture your thoughts.</small></a>
    <a class="tile" href="#ai"><img alt="" src="/tiles/ai.jpg" /><b>AI Assistant</b><small>Get help, anytime.</small></a>
  </div>

  <section id="timer" class="page" hidden>
    <div class="back-row"><a class="back" href="#home">← Back</a></div>
    <h2>Focus Timer</h2>
    <button id="dial" aria-label="Start or pause timer"><b></b></button>
    <div id="time">00:00:00.00</div>
    <p id="state">Focusing. Tap to pause</p>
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
      <label id="todoLabel" class="composer-label" for="todoText">Write your plan</label>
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
      <a class="back" href="#home">&#8592; Back</a>
    </div>
    <h2>Beautiful Nature Music</h2>
    <p><small>Pick a calming piano &amp; nature track to play.</small></p>
    <div id="natureGrid" class="tool-grid nature-grid"></div>
    <div class="row" style="margin-top:18px; align-items:center">
      <a id="natureOpen" class="chip" href="https://www.youtube.com/watch?v=Ejv96a_QwP4" target="_blank" rel="noopener noreferrer">Open on YouTube</a>
    </div>
    <iframe id="naturePlayer" title="Nature music player" allow="autoplay; encrypted-media"></iframe>

  </section>

  <section id="spotify" class="page" hidden>
    <div class="back-row">
      <a class="back" href="#home">← Back</a>
    </div>
    <h2>Spotify</h2>
    <p><small>Search and play songs free inside MindDesk — or connect a Spotify Premium account to mirror and control your Spotify app.</small></p>
    <div class="sp-search-head">
      <h3>Search &amp; play</h3>
      <small>Type any song, artist or album - no Spotify Premium or login needed. Pick a result and the queue plays one song after another, adding related songs automatically when the list runs out.</small>
    </div>
    <form id="qf" class="row"><input id="sq" placeholder="Search songs, e.g. Hum Tum" autocomplete="off" /><button id="spSearchBtn" type="submit">Search</button></form>
    <div class="row">
      <button class="chip sp-chip" type="button" data-q="lofi study">Lo-fi study</button>
      <button class="chip sp-chip" type="button" data-q="calm songs">Calm</button>
      <button class="chip sp-chip" type="button" data-q="focus music">Focus</button>
      <button class="chip sp-chip" type="button" data-q="nature sounds">Nature sounds</button>
    </div>
    <div id="spQueue" class="sp-queue" hidden></div>
    <div id="musicResults" class="music-results" role="list" hidden></div>
    <p id="spMsg" class="sp-msg" role="status" hidden></p>
    <div id="spLive" class="sp-live" data-state="off">
      <div class="sp-live-head">
        <span class="sp-dot" aria-hidden="true"></span>
        <div class="sp-live-copy">
          <strong id="spLiveTitle">Spotify account</strong>
          <small id="spLiveText">Connect your Spotify account to mirror and control whatever is playing in your Spotify app.</small>
        </div>
        <button id="spLiveBtn" type="button">Connect Spotify</button>
      </div>
      <details id="spSetup" class="sp-setup">
        <summary>One-time connection setup</summary>
        <ol>
          <li>Open the <a href="https://developer.spotify.com/dashboard" target="_blank" rel="noopener noreferrer">Spotify Developer Dashboard</a>, log in, press <b>Create app</b> and choose <b>Web API</b>.</li>
          <li>Open your app's <b>Settings</b>, press <b>Add</b> under <b>Redirect URIs</b>, and paste this exact value (including the trailing <code>/</code>): <span class="sp-uri"><code id="spRedirect"></code><button id="spCopyUri" type="button">Copy</button></span></li>
          <li>Press <b>Save</b>. The Redirect URI must match character-for-character and belong to the same app as the Client ID below — a preview URL or <code>localhost</code> needs its own entry.</li>
          <li>Copy that app's <b>Client ID</b>, paste it below and press <b>Connect</b>.</li>
        </ol>
        <p class="sp-note"><b>Seeing “redirect_uri: Not matching configuration”?</b> Add the Redirect URI above to the same Spotify app that owns your Client ID, then press Connect again. Check the domain (<code>www</code> vs no <code>www</code>), <code>https</code>, and the trailing <code>/</code>.</p>
        <div class="sp-setup-row">
          <input id="spClientId" placeholder="Spotify Client ID" autocomplete="off" spellcheck="false" />
          <button id="spConnect" type="button">Connect</button>
        </div>
        <small id="spSetupHint">Pause, skip and seek control your active Spotify app (Spotify Premium is required for playback control). Keep MindDesk open in a tab while you listen.</small>
      </details>
    </div>
    <p><small>Or paste a Spotify playlist, album or track link to use Spotify's own player.</small></p>
    <form id="sf" class="row"><input id="su" placeholder="Paste a Spotify playlist, album, or track link" required /><button id="sfBtn" type="submit">Load player</button></form>
    <small id="sfHint">Paste a song or playlist link, press Load player, and the mini player follows you across every page.</small>
  </section>

  <section id="slides" class="page" hidden>
    <a class="back" href="#home">← Back</a>
    <h2>Classroom Slides</h2>
    <button id="addSlides" class="add-square" type="button">+Add</button>
    <input id="add" type="file" accept=".pdf,.pptx,.txt" multiple hidden />
    <ul id="files"></ul>
  </section>

      <section id="note" class="page" hidden>
    <a class="back" href="#home">&#8592; Back</a>
    <h2>Notes</h2>
    <button id="addNote" class="add-square" type="button">+Add</button>
    <input id="noteFile" type="file" accept="application/pdf,.pdf" multiple hidden />
    <ul id="noteList"></ul>
  </section>

  <section id="ai" class="page" hidden>
    <a class="back" href="#home">← Back</a>
    <h2>AI Assistant</h2>
    <button id="addAI" class="add-square" type="button">+Add</button>
    <input id="aiFile" type="file" accept="application/pdf,.pdf" multiple hidden />
    <ul id="aiFiles"></ul>
    <div id="aiChat" hidden>
      <div class="row"><select id="ctx" aria-label="Slide to use"></select></div>
      <div id="chat"><p><small>Ask me anything about the PDF I just reviewed.</small></p></div>
      <form id="cf" class="row"><input id="ci" placeholder="Ask about your topic" required /><button type="submit">Ask</button></form>
    </div>
  </section>
  <div id="embedHost" class="embed-host"><div id="player"></div><div id="ytPlayer" class="yt-player" hidden></div></div>
</main>`;

const DAY_COVER = "url('/cover-day.jpg')";
const NIGHT_COVER = "url('/cover.jpg')";
const hero = byId('hero');
const applyCover = (): void => {
  const hour = new Date().getHours();
  hero.style.setProperty('--cover', hour >= 6 && hour < 18 ? DAY_COVER : NIGHT_COVER);
};
applyCover();
window.setInterval(applyCover, 60_000);

const themeSelect = byId<HTMLSelectElement>('theme');
const setTheme = (t: Theme): void => {
  document.documentElement.dataset.t = t;
  themeSelect.value = t;
  save('theme', t);
};
const savedTheme = load<string>('theme', 'dark');
setTheme(savedTheme === 'paper' || savedTheme === 'white' ? 'white' : 'dark');
themeSelect.onchange = () => setTheme(themeSelect.value as Theme);

const route = (): void => {
  const raw = location.hash.slice(1) || 'home';
  const id = (document.getElementById(raw) ? raw : 'home') as PageId;
  document.querySelectorAll<HTMLElement>('.page').forEach((x) => {
    x.hidden = x.id !== id;
  });
  document.body.dataset.page = id;
  window.scrollTo(0, 0);
};
window.onhashchange = route;
route();

initTimer();
initTodos();
initNotes();
initMusic();
initSpotify();
initSlides();
initAI();
