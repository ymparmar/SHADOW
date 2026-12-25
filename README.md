# SHADOW v3.0 — Digital Companion Workspace

SHADOW v3.0 is a monetizable, production-grade digital companion living in an atmospheric virtual room.

This repository also keeps the existing SHADOW Android wrapper (`app/`) and GitHub Pages entrypoint so the project site and native shell can keep loading the companion UI.

## What's New in v3.0

1. **Companion Modes / Personas**:
   - Switch anytime between **Calm Companion**, **Deep Work Coach**, **Creative Partner**, and **Daily Strategist**.
   - Each mode adapts the virtual room's mood glow, quick-starter prompts, server-side system prompt, and Interactive Demo Mode responses.
2. **Daily Focus & Goal Tracker**:
   - Set up to **3 daily priorities**, check them off with live progress tracking, and optionally inject active priorities into SHADOW's chat context.
   - Built-in **Pomodoro Focus Timer** (25m / 50m / custom) that shifts SHADOW into `reading`/Focus mode in the virtual room with a live topbar countdown.
3. **Optional BYOK (Bring Your Own OpenAI Key) + SHADOW Pro**:
   - **Settings / AI Key** modal lets users paste their own `OPENAI_API_KEY` (stored strictly in browser `localStorage`, sent via `X-OpenAI-Key`, never logged or saved on the server) to unlock live AI immediately.
   - **SHADOW Pro** modal compares Free vs Pro tiers (Cloud Sync, Unlimited Memory, Custom Voices, Priority Models) with an early-access waitlist form (`POST /api/waitlist`), ready to wire to Stripe/Razorpay.
4. **Keyboard Shortcuts & Polish**:
   - `Cmd/Ctrl + K` — New conversation thread
   - `Cmd/Ctrl + /` — Focus chat input
   - `Esc` — Close active drawer or modal
5. **Streaming + mobile-first workspace**:
   - SSE chat streaming with Interactive Demo Mode fallback
   - Modular Express backend and Vercel serverless entrypoint (`api/index.js` + `vercel.json`)
   - Mobile-first responsive CSS with chat / virtual-room tabs on small screens

## Run Locally

```bash
npm install
cp .env.example .env   # optional — Interactive Demo Mode & BYOK work with zero setup
npm start
```

Then open [http://localhost:3000](http://localhost:3000). Health check: `GET /api/status`.

## Deploy

- **Node / any host**: `npm start` (Express serves `public/` and `/api/*`).
- **Vercel**: uses `api/index.js` and `vercel.json`. Set `OPENAI_API_KEY` in project env if you want server-side live AI.

## GitHub Pages and Android

GitHub Pages continues to publish this repository from `main` `/`. The root `index.html` loads the v3 UI from `public/`. Full chat, memory, waitlist, and streaming need the Express/Vercel backend, because Pages is static hosting.

The Android app in `app/` is unchanged and still loads `https://ymparmar.github.io/SHADOW/`. After this upgrade, that Pages URL shows the v3 interface; live chat still needs a running SHADOW backend.
