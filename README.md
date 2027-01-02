# SHADOW v8.6.11

SHADOW v8.6.11 fills the recharge tracker from operator notifications, shows plan-cycle data use, adds dated Jio Airtel and BSNL plan listings, and decodes HTML entities in external content.

SHADOW v8.6.9 keeps each shopping category to matching products and shows the real source date, or says when the source date was not published.

SHADOW v8.6.8 says when a search has no matching offers, keeps unfiltered coupon lists mixed, and stores a deduplicated learn snapshot.

SHADOW v8.6.7 keeps food coupons to grocery, prefers recently updated offers, and removes duplicate articles.

SHADOW v8.6.6 shows only current coupons and food deals, and sorts live articles newest first with IST dates.

SHADOW v8.6.5 puts each news headline under its source and time, and shows the USD/INR source time in IST.

SHADOW v8.6.4 keeps news and USD/INR rates live: fresh headlines only, and the newest real FX quote with its source date.

SHADOW v8.6.3 keeps the Chat mode buttons fully visible on phone screens.

SHADOW v8.6.2 shows every Today command reply in an inline card and keeps the Chat key banner from covering the conversation.

SHADOW v8.4.0 keeps a private on-device Life timeline for places, app usage, sleep estimates, and mood estimates, plus an opt-in WhatsApp reply log. Raw phone data stays on the device.

SHADOW v8.3.4 reads natural English, Hinglish, and Hindi commands in India time, and saves reminders, expenses, and notes from Today and Chat without an AI key.

SHADOW v8.3.3 replaces stale chat copy with the current state: Shadow Core commands work without an AI key, and full AI chat needs a free key in Profile → AI Engine.

SHADOW v8.3.2 sends GitHub Pages and Android WebView API calls to the Vercel backend, loads version.json from the /SHADOW/ path, proxies the USD to INR rate, and hides the Today/Trade stats bar on More.

SHADOW v8.3.1 pins the bottom navigation to the phone viewport, keeps a single active tab, opens More as a full page above the bar, and recovers chat threads when a stored conversation is missing.

SHADOW v8.3.0 keeps important phone alerts on the device, saves reminders and notes, and runs Shadow Core commands inside the app. OTP codes are never stored. Empty sources stay empty and say what to set up.

SHADOW v8.2.1 fixes tab switching so Learn, Chat, Trade, and More each show their own screen. The boot sequence always dismisses, Today no longer stacks glass panels, and the command placeholder stays clear of Go.

SHADOW v8.2.0 turns Today into a personal OS home. A living core greets Yashrajsinh by India time of day, reads a briefing built only from data already on the device or live APIs, and listens when the core is held. Empty sources stay empty and say what to set up.

SHADOW v8.1.1 keeps the daily Learn refresh reliable. Books, articles, and videos update from the Vercel cron, the GitHub Actions snapshot commit, and the Android worker. A temporary YouTube, RSS, or catalog failure keeps previously verified items instead of shrinking the list.

SHADOW v8.1.0 adds a token-based light, dark, and AMOLED design system, Lucide icons, and richer images, on top of the v7.9 Learn hub, Auto-Trade watchdog, Games, Today, saved library, news, calendar, recharge, and Smart Alerts.

The Android wrapper in `app/` loads `https://ymparmar.github.io/SHADOW/`. After this release lands on `main`, reinstall the new APK so background Auto-Trade uses the new live-order, risk, and alert rules.

## What's real in v8.1.0

1. **Appearance** — the app follows the system light/dark setting by default. Settings can lock Light, Dark, or AMOLED. The switch animates.
2. **Icons** — Lucide icons replace emoji UI marks. The Android launcher has foreground, background, and monochrome layers, plus a splash screen.
3. **Images** — book covers, video thumbnails, article feed images when the feed publishes one, and CoinGecko coin logos. Empty states use in-app SVG art.

## What's real in v7.9.0

1. **Learn hub** — bottom nav is Today, Learn, Chat, Trade, More. Learn groups Books, Listen, Articles, Videos, and AI Feed. Games and Saved stay under More.
2. **Books** — Open Library titles, covers, and years. Full text only for public-domain or openly licensed books. Copyrighted books show original key ideas plus borrow, preview, and buy links.
3. **Listen** — Web Speech on the web and Android TextToSpeech in the APK, with a mini player, full player, speed, voice, sleep timer, and sentence highlight. Copyrighted books read only SHADOW key ideas. Matching public-domain LibriVox recordings play when the live API returns tracks.
4. **Articles** — curated original links such as Paul Graham essays, plus live RSS headlines. SHADOW does not paste copyrighted article text.
5. **Videos** — official YouTube embeds. Every ID is checked with YouTube oEmbed; dead IDs are skipped.
6. **Daily freshness** — Vercel cron `0 2 * * *` UTC hits `/api/cron/refresh-learn`. That route accepts only `Authorization: Bearer $CRON_SECRET`. If `CRON_SECRET` is unset, the route fails closed. GitHub Actions `learn-refresh.yml` runs `15 2 * * *` UTC and commits `data/learn-snapshot.json` plus `public/data/learn-snapshot.json`. The workflow already requests `contents: write`, so the repository-wide Actions permission can stay read-only. The API serves the newest of the bundled snapshot, `/tmp`, and the published GitHub snapshot. The app shows `Updated today HH:MM` and a stale warning after 36 hours.
7. **Auto-Trade watchdog** — WorkManager checks every 15 minutes, restarts the foreground scanner, sends a 4-hour hold heartbeat, and alerts if no market check happened for 30 minutes. Daily and monthly reports are scheduled by WorkManager for 21:00 IST.

## What's real in v7.8.0

1. **Games feed** — More → Games opens a vertical play feed. Each card is an original canvas mini-game. Scores, streak, and XP stay on the phone. No ads.

## What's real in v7.7.0

1. **Today home** — bento cards for today's money, trade P&L, bills, calendar, live news, and the latest saved reel. Empty cards stay empty.
2. **Instagram saved library** — Instagram has no public saved-posts API. Share a reel to SHADOW, or import the official `saved_posts.json` export. The library stays on the phone.
3. **Live news digest** — `GET /api/news/digest` reads public RSS feeds for the topics you pick.
4. **Phone calendar** — Android reads today and the next 7 days from CalendarContract after you grant Calendar permission.

## What's real in v7.6.0

1. **Live usage** — the Android APK reads today's and 30-day mobile/Wi-Fi totals from `NetworkStatsManager` after Usage Access is granted. The browser explains that device usage needs the APK.
2. **Live recharge recommender** — `GET /api/recharge/plans` fetches official operator pages, ranks live plans by ₹/day and ₹/GB, and marks blocked operators as unavailable with a 1-tap official link.
3. **Freshness** — live views show `Live · Updated …` and can be refreshed manually or when you switch back to the tab.

## What's real in v7.5.0

1. **Smart Alerts** — the existing Notification Access listener still parses UPI, and now also detects payment failures, subscription renewals, and bill/EMI/card due alerts from mail, SMS, Play, telecom, OTT, and bank apps. OTPs and promo spam are ignored.
2. **Alerts & Bills center** — header bell, urgent banner, Mark Paid / Telegram / Dismiss, and a manual watchlist with 3-day, 1-day, and due-day reminders. Auto-capture needs the Android APK; manual reminders work in the browser too.

## What's real in v7.4.0

1. **Live AI Feed** — `GET /api/ai/feed` pulls real RSS/Atom/JSON from OpenAI, Google DeepMind, Google AI, Hugging Face, TechCrunch, The Verge, MIT Technology Review, Ars Technica, The Decoder, NVIDIA, Simon Willison, Dev.to prompt/LLM posts, Latent Space, Hacker News, Hugging Face Daily Papers, arXiv, and GitHub. Items are categorized as Breaking, Tips, Models, or Tools, cached for 8 minutes, and never fabricated.
2. **AI Feed tab** — mobile highlights, filters, search, save/bookmark, Read, and 1-tap Telegram send. A Breaking AI Telegram toggle can push newly discovered must-read items.

## What's real in v7.3.0

1. **`[LIVE]` / `[PAPER]` alerts** — every BUY, SELL, and order-failure Telegram message starts with the true venue. Live Mode never silently falls back to paper after a Binance error.
2. **Spot balance sizing** — live buys query free USDT, skip doomed orders below `$5.50`, and otherwise spend up to 98% of available balance rounded to Binance filters.
3. **Break-even + trailing SL** — default hard SL is 1.6%. After +0.8% the stop moves to entry + 0.15%. After +1.2% a trailing stop follows the peak so winners are not cut at +0.3%.
4. **Trend filter + cooldown** — 15m EMA/momentum blocks falling-knife buys. A stop-loss exit cools that pair down for 2 hours by default.
5. **SELL P&L** — every SELL alert includes entry, exit, net `%` and `$` after ~0.2% fees, and the exit reason.
6. **In-app updater** — Android checks GitHub Releases and `version.json`, downloads `SHADOW-app-debug.apk` from the latest GitHub Release, and opens the native installer through FileProvider. Debug APKs are signed with the committed `app/debug.keystore` so updates keep app data.
7. **Self-tuning risk** — Auto-Trade adapts SL, TP, trailing stop, and cooldown from live 15m volatility plus Fear & Greed.
8. **Background Auto-Trade price refresh** — every scan fetches live prices for the selected pair **and** every open position, so TP/SL/trailing keeps working if you browse another coin. Coin List taps change the chart only while a position is open.
9. **Auto-UPI capture** — failed, declined, pending, OTP, and collect/request alerts are ignored. Bank SMS without ₹ (`debited by 450.00`) is parsed. Google Messages, Samsung Messages, Truecaller, CRED, Jupiter, Fi, Slice, Amazon Pay, Navi, Super.money, FamPay, and WhatsApp Pay are included. Multi-line InboxStyle text is read.
10. **IST day keys** — payments, habits, reports, and daily trade guards use `Asia/Kolkata`, so 00:00–05:30 IST stays on the Indian calendar day.
11. **Live Deal Finder** — `/api/deals/search` and `/api/deals/trending` return real Flipkart search prices plus Dealsmagnet/GrabOn deal feeds. No fabricated prices.
12. **Auto-adaptive regime** — `/api/crypto/sentiment` uses live Fear & Greed, crypto RSS headlines, and BTC 24h change to recommend Dip Buyer, Momentum, or Safe Pause. Self-tune still adjusts SL/TP/trail/cooldown from live volatility.

## Free AI keys

- Gemini: [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)
- Groq: [https://console.groq.com/keys](https://console.groq.com/keys)
- OpenRouter: [https://openrouter.ai/keys](https://openrouter.ai/keys)
- OpenAI (optional, paid): [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)

Paste the key in **Profile → AI Engine**, then tap **Test Connection**.

## Phone setup

1. Install the latest APK from the Android GitHub Actions artifacts (`assembleDebug` and `assembleRelease`).
2. Tap **Enable Notifications** and allow the Android permission dialog.
3. On Android 13+ sideloaded APKs: **Settings → Apps → SHADOW → ⋮ → Allow restricted settings**.
4. Tap **Enable Auto-UPI Tracker** and turn on SHADOW in notification access.
5. Allow exact alarms if Android shows that prompt.
6. Keep Auto-Trade ON, allow the persistent SHADOW Auto-Trade notification, and exempt SHADOW from battery optimization so background scans continue with the screen locked.
7. Add a free AI key.
8. Optional: Telegram bot token + chat ID, WhatsApp number, UPI ID, trade-only exchange keys.

## Run locally

```bash
npm install
cp .env.example .env   # optional server keys
npm start
npm test
```

Open [http://localhost:3000](http://localhost:3000).

Health checks:
- `GET /api/health`
- `GET /api/status`
- `GET /api/crypto/prices`
- `GET /api/crypto/klines?symbol=BTCUSDT`
- `GET /api/deals/search?q=iphone`
- `GET /api/deals/trending`
- `POST /api/alerts/telegram`
- `POST /api/trade/live-order`
- `POST /api/trade/spot-balance`
- `GET /api/app/version`
- `GET /api/ai/feed`
- `GET /api/recharge/plans?operator=vi&planType=prepaid`

## Deploy

- **Node / any host**: `npm start`
- **Vercel**: `api/index.js` + `vercel.json`
- **GitHub Pages**: publishes `/` from `main`. Static hosting uses on-device storage and direct provider/price fetches. Live signed orders, deal search, and the AI Feed need the SHADOW backend.
