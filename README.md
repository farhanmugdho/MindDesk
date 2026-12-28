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
| Deployment | Vercel (`vercel.json`) | `vercel.json` |

## Features

- **Focus Timer** — visual dial timer
- **To-Do List** — tasks saved in localStorage
- **Music Player** — Web Audio nature sounds, Spotify embed and a persistent mini player (song, artist, cover art) below the cover photo on every page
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

<!-- language-stats-refresh-2 -->
