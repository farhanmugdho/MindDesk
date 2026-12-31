# MindDesk — Your Digital Study Companion

Live: https://minddesk-ten.vercel.app

A calm, single-page study workspace built with **TypeScript** (Vite frontend) and **PHP** (Vercel Serverless Function backend).

## Stack

| Layer | Tech | Location |
| --- | --- | --- |
| UI & logic | TypeScript (strict) | `src/` |
| Styles | CSS | `src/styles.css` |
| Entry shell | Vite `index.html` | `index.html` |
| Cover assets | JPEG | `public/cover-day.jpg`, `public/cover.jpg` |
| AI endpoint | PHP 8.x (`vercel-php@0.9.0`) | `api/chat.php` |
| Spotify details endpoint | PHP 8.x (`vercel-php@0.9.0`) | `api/spotify.php` |
| Free music search endpoint | PHP 8.x (`vercel-php@0.9.0`) | `api/music-search.php` |
| Deployment | Vercel (`vercel.json`) | `vercel.json` |

## Features

- **Focus Timer** — visual dial timer
- **To-Do List** — tasks saved in localStorage
- **Music Player** - Web Audio nature sounds, plus a persistent Spotify player bar directly below the cover photo that shows what you are listening to in your Spotify app and lets you pause, skip, seek, shuffle and repeat it (connect your Spotify account on the Spotify page; an in-page embed fallback is available without connecting). On a first visit the bar stays hidden; opening **Music → Spotify** (or starting a song) reveals it, and it stays visible across pages and refreshes until you close it with the **×** button at its top right (closing also pauses in-page playback). The bar's **Play** button stays enabled on every page without a Spotify connection - on the home page or any tool it starts a free, non-stop lo-fi study mix, and it resumes your last song after a reload. Anyone without Spotify Premium can use the **Search & play** box on the Spotify page: search a song like "Hum Tum", pick a result, and when it finishes the next song in the result list starts automatically - and when the list runs out, more related songs are added automatically like a radio station so playback keeps going inside MindDesk via `/api/music-search.php` (YouTube embed, no login or key required)
- **Classroom Slides** — text extraction from PDF (`pdfjs-dist`), PPTX (`jszip`) and TXT
- **Notes** — multiple saved notes
- **AI Assistant** — summarizes and answers questions about uploaded PDFs and slides via `/api/chat` (Google Gemini free tier)
- **Themes & Cover** — Dark and White themes, plus automatic day/night cover based on local time

## Development

```bash
npm install
npm run dev      # Vite dev server (frontend)
npm run build    # tsc --noEmit && vite build
```

## Deploy

Git push to `main` auto-deploys the Vercel project `mugdho2/minddesk`.

### AI Assistant environment variables

Set these in the Vercel project settings (or `.env.local` with `vercel dev`):

- `GEMINI_API_KEY` — free Google Gemini API key from https://aistudio.google.com/apikey, used by `api/chat.php`
- `GEMINI_MODEL` — optional, defaults to `gemini-3.8-flash`

The rest of MindDesk works without these variables.

### Connecting the Spotify player

The bar under the cover photo mirrors and controls the Spotify app/device you are already using (Spotify Connect). It uses Spotify's Web API with the Authorization Code + PKCE flow entirely in the browser — no client secret, server endpoint or environment variable is required.

One-time setup (done in the app, stored in this browser's localStorage):

1. Open the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), log in and create an app (choose **Web API**).
2. Open the app's **Settings**, press **Add** under **Redirect URIs**, and paste the exact **Redirect URI** shown on MindDesk's Spotify page (for production: `https://minddesk-ten.vercel.app/`). Press **Save**.
3. Copy the app's **Client ID**, paste it into the Spotify page on MindDesk and press **Connect**, then approve access with your Spotify account.

> **`redirect_uri: Not matching configuration`?** Spotify rejects the sign-in before MindDesk can handle it. Add the exact URL shown on MindDesk's Spotify page (including `https://` and the trailing `/`) to the **same Spotify app that owns the Client ID you pasted**, then press **Connect** again. If you use `localhost`, a Vercel preview URL, or `www`, that exact address must be added as its own Redirect URI.

Notes:
- **`403` / "Spotify blocked that action" or "Spotify refused"**: Since Spotify's February 2026 Developer Mode rules, the account that owns the developer app needs **Spotify Premium** for every Web API request (including reading what is playing), and any other Spotify account that signs in must be added under **User Management** in the Spotify Developer Dashboard (up to 5 users). Playback control also requires Premium on the listening account. Start a normal online song on an active device and avoid ads/local/offline files. MindDesk now shows the exact Spotify reason in the message below the player.
- Playback **control** (pause, play, next, previous, seek, shuffle, repeat) requires a Spotify Premium account and an active Spotify device. Spotify's error message is shown in the bar if control is refused.
- The bar polls `/v1/me/player` every few seconds while the tab is visible and syncs in both directions, so actions in the Spotify app and in MindDesk stay together.
- Without a connection (or without Premium), the mini-player **Play** button is still active whenever the bar is visible: pressing it on the home page (or inside any tool) starts a free non-stop lo-fi study station, and after a reload it restores your last song paused so Play can resume it. The bar is hidden on a first visit, appears when you open **Music → Spotify** or start a song, and remains visible across pages and reloads until you press its top-right **×** button. For a specific song, use **Search & play** on the Spotify page: type a song name, click a result, and the list plays continuously inside MindDesk — songs play one by one through a Spotify-style Play queue (with Next track, Shuffle and Repeat off / all / one), the next result starts automatically when one ends, related songs are added automatically when the list runs out (Next never replays the same song unless Repeat one is on), and unavailable results are skipped. Pasting a single Spotify track link also fills the queue with related songs automatically; playlists and albums still use Spotify's in-page embed player as a fallback.
- **Free search** is powered by YouTube Music search results and YouTube's public embed player through `/api/music-search.php`, because Spotify's own search API requires Premium on the developer app owner account. Results show album art, song and artist; clicking one plays it inside MindDesk, auto-advances through the list, and adds related songs automatically when the list is done so playback keeps going without leaving the app.

<!-- language-stats-refresh-2 -->
