# MindDesk — Your Digital Study Companion

Live: https://minddesk-ten.vercel.app

A calm, single-page study workspace built with **TypeScript** (Vite frontend) and **PHP** (Vercel Serverless Function backend).

## Stack

| Layer | Tech | Location |
| --- | --- | --- |
| UI & logic | TypeScript (strict) | `src/` |
| Styles | CSS | `src/styles.css` |
| Entry shell | Vite `index.html` | `index.html` |
| Cover asset | JPEG | `public/cover.jpg` |
| AI endpoint | PHP 8.x (`vercel-php@0.9.0`) | `api/chat.php` |
| Deployment | Vercel (`vercel.json`) | `vercel.json` |

## Features

- **Focus Timer** — visual dial timer
- **To-Do List** — tasks saved in localStorage
- **Music Player** — Web Audio nature sounds, Spotify and YouTube embeds
- **Classroom Slides** — text extraction from PDF (`pdfjs-dist`), PPTX (`jszip`) and TXT
- **Notes** — multiple saved notes
- **AI Assistant** — asks questions about uploaded slides via `/api/chat`
- **Themes & Cover** — Night Desk, Rainy Blue, Forest, Paper, plus custom cover upload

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

- `APP_PASSCODE` — passcode requested in the browser before chatting
- `ANTHROPIC_API_KEY` — Anthropic API key used by `api/chat.php`
- `ANTHROPIC_MODEL` — optional, defaults to `claude-haiku-4-5`

The rest of MindDesk works without these variables.

<!-- language-stats-refresh-2 -->
