# MindDesk

<p align="center">
  <img src="./Cozy%20Rainy%20Night%20Study%20Desk.png" alt="MindDesk cover" width="100%" />
</p>

<p align="center">
  <strong>Your calm, all-in-one digital study workspace.</strong>
</p>

<p align="center">
  <a href="https://minddesk-ten.vercel.app">Live Demo</a> ·
  <a href="#demo-video">Demo Video</a> ·
  <a href="#key-features">Features</a> ·
  <a href="#getting-started">Getting Started</a>
</p>

---

## Overview

**MindDesk** is a single-page study companion designed to help students focus, plan, and learn without switching between multiple apps. It combines a focus timer, task planning, ambient music, slide/document support, PDF note storage, and an AI study assistant in a clean, distraction-free interface.

Built with a **TypeScript + Vite** frontend and lightweight **PHP serverless endpoints** (for Vercel), MindDesk keeps the experience fast, simple, and practical for everyday study sessions.

## Demo Video

[![Watch the MindDesk demo](./Cozy%20Rainy%20Night%20Study%20Desk.png)](./MindDesk-promo.mp4)

**Watch or download:** [`MindDesk-promo.mp4`](./MindDesk-promo.mp4) · MP4 (H.264 + AAC) · 1280×720 (720p) · ~2 min 8 sec

<video src="./MindDesk-promo.mp4" controls width="100%" poster="./Cozy%20Rainy%20Night%20Study%20Desk.png">
  Your browser does not support embedded video. Open the demo directly: <a href="./MindDesk-promo.mp4">MindDesk-promo.mp4</a>
</video>

> Tip: On GitHub, use the thumbnail or the direct link above to play the video. In Markdown viewers with HTML5 video support, the inline player will play it directly.

---

## Key Features

### 1. Focus Timer
A visual dial timer built for deep-focus study sessions.
- **Tap-to-control dial:** Start/pause directly from the timer dial.
- **Precise tracking:** Displays elapsed time in `HH:MM:SS.CS` format.
- **Session controls:** Dedicated **Stop** and **Reset** actions.
- **Live status feedback:** Clear "Focusing / Paused / Stopped" states.
- **Visual progress:** The dial progress updates as the session runs.

### 2. To-Do List
A lightweight planner for daily study goals.
- **Create and edit plans:** Add tasks and update them anytime.
- **Completion tracking:** Mark tasks as done with checkboxes.
- **Saved timestamps:** Each task records when it was saved.
- **Persistent storage:** Tasks are saved in browser `localStorage`.
- **Quick cleanup:** Delete tasks you no longer need.

### 3. Music Player
A study-friendly music experience with ambient sounds and Spotify-powered options.
- **Curated nature soundscapes:** Built-in ambient tracks (piano, rain, forest, ocean, stream, and more) via embedded YouTube playback.
- **Persistent mini player:** A compact player bar below the cover stays accessible across pages.
- **Spotify Connect support:** Connect your Spotify account to mirror/control playback from an active Spotify device.
- **Rich controls:** Play/pause, previous/next, seek, shuffle, and repeat (when supported).
- **In-app search & play:** Search songs from the Spotify page and play results inside MindDesk.
- **Continuous listening:** Results can auto-advance and add related songs for a radio-like flow.
- **Fallback-friendly playback:** A starter/lo-fi option helps you start music quickly, even without a full Spotify setup.
- **User control:** Hide the mini player anytime with the close (`×`) button.

### 4. Classroom Slides
Upload study materials and extract text for reading and AI context.
- **Supported formats:** PDF (`.pdf`), PowerPoint (`.pptx`), and plain text (`.txt`).
- **Client-side extraction:** Uses `pdfjs-dist` for PDFs and `jszip` for PPTX slide XML.
- **Reusable document list:** Uploaded files are saved locally for quick access.
- **AI context selection:** Choose a document to use as context in the AI Assistant.
- **Easy file management:** Remove documents when they’re no longer needed.

### 5. Notes
A dedicated space for keeping study PDFs close at hand.
- **PDF uploads:** Save PDF notes directly in the app.
- **Reliable local storage:** Stored in **IndexedDB** (better for file blobs).
- **Automatic migration:** Migrates older legacy note entries when present.
- **Open in a new tab:** Quickly view saved PDFs.
- **Simple management:** Delete saved notes anytime.

### 6. AI Assistant
An integrated study assistant for understanding and reviewing materials.
- **Document-aware help:** Ask questions using the selected uploaded slide/document as context.
- **Summaries & explanations:** Get clear summaries, key points, and simpler explanations of difficult topics.
- **Study-focused responses:** Designed for practical, structured learning support.
- **Serverless backend:** Powered by `api/chat.php`.
- **Flexible provider setup:** Supports OpenAI, Anthropic, and a free fallback (works out of the box when no key is configured).

### 7. Themes & Adaptive Cover
A polished, calming interface that fits your environment.
- **Theme modes:** Dark and White themes.
- **Day/Night cover:** Hero cover adapts automatically based on local time.
- **Distraction-free design:** Minimal layout focused on study flow.
- **Responsive UI:** Works across desktop and mobile screen sizes.

---

## Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| Frontend | TypeScript (strict), HTML, CSS | App UI and client-side logic |
| Build Tool | Vite | Dev server and production bundling |
| PDF Parsing | `pdfjs-dist` | Extract text from PDF files |
| PPTX Parsing | `jszip` | Read PPTX slide content |
| Backend (Serverless) | PHP 8.x (Vercel Functions) | API endpoints |
| AI Endpoint | `api/chat.php` | AI assistant requests |
| Music Search Endpoint | `api/music-search.php` | In-app song search results |
| Spotify Metadata Endpoint | `api/spotify.php` | Fetch Spotify link details (title/artist/art) |
| Deployment | Vercel | Hosting + serverless runtime |
| Storage | `localStorage`, IndexedDB | Persist tasks, docs, notes, and settings |

## Project Structure

```text
MindDesk/
├── api/
│   ├── chat.php                 # AI assistant endpoint
│   ├── music-search.php         # Free music search endpoint
│   └── spotify.php              # Spotify metadata endpoint
├── public/
│   ├── cover.jpg                # Night cover
│   ├── cover-day.jpg            # Day cover
│   └── tiles/                   # Feature tile images
├── src/
│   ├── modules/
│   │   ├── ai.ts                # AI assistant logic/UI
│   │   ├── music.ts             # Ambient music module
│   │   ├── notes.ts             # PDF notes (IndexedDB)
│   │   ├── slides.ts            # Slide/text extraction
│   │   ├── spotify.ts           # Spotify/player integration
│   │   ├── timer.ts             # Focus timer
│   │   └── todo.ts              # To-do list
│   ├── dom.ts                   # DOM helpers
│   ├── main.ts                  # App bootstrap/UI shell
│   ├── storage.ts               # localStorage helpers
│   ├── styles.css               # Styles
│   └── types.ts                 # Shared types
├── Cozy Rainy Night Study Desk.png
├── Sunlit Modern Workspace by the Window.png
├── MindDesk-promo.mp4           # Product demo video
├── index.html
├── package.json
├── tsconfig.json
├── vercel.json
└── vite.config.ts
```

---

## Getting Started

### Prerequisites
- **Node.js** (LTS recommended)
- **npm**

### Install & Run

```bash
# 1. Install dependencies
npm install

# 2. Start the development server
npm run dev

# 3. Build for production
npm run build

# 4. Preview the production build
npm run preview
```

The Vite dev server will print a local URL (typically `http://localhost:5173`).

> **Note:** The frontend runs with Vite. The `/api/*.php` endpoints are configured for Vercel's PHP runtime. For full local testing of those endpoints, use a Vercel-compatible local workflow (e.g., `vercel dev`) with the appropriate setup.

---

## Configuration

### AI Assistant (optional but recommended for custom providers)

The AI assistant uses `api/chat.php` and supports multiple providers.

| Variable | Required | Description |
|---|---|---|
| `OPENAI_API_KEY` | Optional | Enables OpenAI responses |
| `OPENAI_MODEL` | Optional | OpenAI model (default: `gpt-4o-mini`) |
| `ANTHROPIC_API_KEY` | Optional | Enables Anthropic Claude responses |
| `ANTHROPIC_MODEL` | Optional | Anthropic model (default: `claude-3-5-sonnet-latest`) |

**Provider priority:**
1. OpenAI (if `OPENAI_API_KEY` is set)
2. Anthropic (if `ANTHROPIC_API_KEY` is set)
3. Free fallback endpoint (no key required)

Set these in Vercel Project Settings (Environment Variables), or in `.env.local` for local Vercel development.

### Spotify Player Setup

MindDesk uses Spotify's Web API with **Authorization Code + PKCE** (no client secret required).

1. Create a Spotify app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) (Web API).
2. Add the exact Redirect URI shown in MindDesk's Spotify page (e.g., `https://minddesk-ten.vercel.app/`).
3. Copy the app **Client ID**.
4. Paste the Client ID in MindDesk's Spotify page and click **Connect**.
5. Authorize access.

**Notes:**
- The Redirect URI must match exactly (including `https://` and trailing `/`).
- If you use localhost/preview URLs, add each exact URL as a Redirect URI.
- Spotify Developer Mode restrictions may apply (including Premium/account access requirements for some API/playback actions).
- Playback control requires an active Spotify device.

---

## Deployment (Vercel)

This project is configured for Vercel deployment.

- **Framework:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **PHP Functions:** `api/*.php` via `vercel-php@0.9.0` (see `vercel.json`)

Deploy by importing the repository into Vercel and setting environment variables as needed.

---

## Data & Privacy

- **Local-first storage:** Most user data stays in the browser.
- **`localStorage`:** Tasks, selected settings, and lightweight app state.
- **IndexedDB:** Uploaded PDF notes/files.
- **AI requests:** When you use the AI assistant, your prompt and selected document context are sent to the configured chat endpoint/provider to generate a response.
- **Third-party services:** Music/Spotify features may interact with YouTube/Spotify services depending on usage.

---

## License

No license file is currently included in this project. Add a `LICENSE` file (e.g., MIT) if you plan to distribute or open-source it with explicit usage terms.
