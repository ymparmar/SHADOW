# SHADOW v5.0 — Extreme Super-App

SHADOW v5.0 upgrades the v3 companion workspace into a mobile-first super-app with live paper trading, freeze reminders, INR cashflow, and a luxury obsidian-neon UI.

This repository keeps the existing SHADOW Android wrapper (`app/`) and GitHub Pages entrypoint so the project site and native shell can keep loading the companion UI.

## What's New in v5.0

1. **5-tab super-app shell** — Chat, Trade, Freeze, Money & Focus, Profile. Instagram-style bottom navigation with live badges.
2. **Chat companion preserved** — 4 modes, streaming/demo replies, voice I/O, markdown, memory, and BYOK.
3. **Live independent crypto desk** — BTC, ETH, SOL, BNB, XRP, DOGE prices, USD/INR toggle, $1,000 paper balance, auto-trade strategies, TP/SL, daily PnL guards, and price alerts.
4. **Freeze reminders** — sticky top banner, repeat alerts, voice/quick capture, and Android ongoing notifications.
5. **Money & Focus** — INR income/expense tracker, UPI/WhatsApp payment links, Pomodoro, daily priorities, and 3-habit streaks.
6. **Profile** — exchange API placeholders, Telegram/WhatsApp alerts, OpenAI BYOK, themes, and Android phone controls.
7. **Extreme app icon** — obsidian shield / crescent-S emblem for PWA and Android launchers.

## Run Locally

```bash
npm install
cp .env.example .env   # optional
npm start
```

Then open [http://localhost:3000](http://localhost:3000).

Health checks:
- `GET /api/health`
- `GET /api/status`
- `GET /api/crypto/prices`
- `POST /api/alerts/telegram`

## Deploy

- **Node / any host**: `npm start` (Express serves `public/` and `/api/*`).
- **Vercel**: uses `api/index.js` and `vercel.json`.

## GitHub Pages and Android

GitHub Pages continues to publish this repository from `main` `/`. The root `index.html` loads the v5 UI from `public/`.

On static Pages hosting, SHADOW falls back to:
- on-device demo chat, threads, and memory
- client-side Binance / CoinGecko price fetches
- local paper trading, freeze reminders, and cashflow

The Android app in `app/` still loads `https://ymparmar.github.io/SHADOW/`. v5 adds the custom launcher icon plus sticky freeze notifications through `AndroidBridge`.
