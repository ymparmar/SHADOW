# SHADOW v7.2.0

SHADOW v7.2.0 is the reliability and India-deals release: background Auto-Trade now refreshes every open position, Auto-UPI capture is stricter and wider, cashflow days follow IST, and a live Deal Finder compares real Indian store prices.

The Android wrapper in `app/` loads `https://ymparmar.github.io/SHADOW/`. GitHub Actions debug APKs are signed with the committed `app/debug.keystore`, so later debug builds can be installed as an update over the existing SHADOW app and keep on-device data and API keys. The first APK signed with this keystore still needs a one-time reinstall if the phone currently has a CI debug build signed with a runner-generated key.

## What's real in v7.2.0

1. **Background Auto-Trade price refresh** — every scan fetches live prices for the selected pair **and** every open position, so TP/SL/trailing keeps working if you browse another coin. Coin List taps change the chart only while a position is open.
2. **Auto-UPI capture** — failed, declined, pending, OTP, and collect/request alerts are ignored. Bank SMS without ₹ (`debited by 450.00`) is parsed. Google Messages, Samsung Messages, Truecaller, CRED, Jupiter, Fi, Slice, Amazon Pay, Navi, Super.money, FamPay, and WhatsApp Pay are included. Multi-line InboxStyle text is read.
3. **IST day keys** — payments, habits, reports, and daily trade guards use `Asia/Kolkata`, so 00:00–05:30 IST stays on the Indian calendar day.
4. **Android 13+ setup hint** — Pulse explains Allow restricted settings → Notification Access → Battery Optimization.
5. **Instant UPI Telegram alerts** — optional toggle. When a real debit/credit is stored and Telegram is configured, SHADOW sends amount, merchant, type, and IST time.
6. **Daily UPI summary** — on-demand plus 21:00 IST Android notification with today's spent, received, and count.
7. **Live Deal Finder** — `/api/deals/search` and `/api/deals/trending` return real Flipkart search prices plus Dealsmagnet/GrabOn deal feeds. No fabricated prices.
8. **Deal intelligence** — natural intent queries, live GrabOn coupons/bank offers, nearby Google Maps compare, and optional Telegram watchlist alerts.
9. **Food & Grocery** — Swiggy, Zomato, Blinkit, Zepto, Instamart, BigBasket, EatSure, and Domino's live coupons plus 1-tap search links.
10. **Me / Timeline** — opt-in GPS timeline, Share → SHADOW, voice/search interest feed, and Telegram summaries.
11. **Auto-adaptive regime** — `/api/crypto/sentiment` uses live Fear & Greed, crypto RSS headlines, and BTC 24h change to recommend Dip Buyer, Momentum, or Safe Pause. TP/SL and size limits stay in force.

## Free AI keys

- Gemini: [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)
- Groq: [https://console.groq.com/keys](https://console.groq.com/keys)
- OpenRouter: [https://openrouter.ai/keys](https://openrouter.ai/keys)
- OpenAI (optional, paid): [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)

Paste the key in **Profile → AI Engine**, then tap **Test Connection**.

## Phone setup

1. Install the latest APK from the Android GitHub Actions artifacts (`assembleDebug` and `assembleRelease`). Later debug APKs signed with `app/debug.keystore` can be installed as an update.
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

## Deploy

- **Node / any host**: `npm start`
- **Vercel**: `api/index.js` + `vercel.json`
- **GitHub Pages**: publishes `/` from `main`. Static hosting uses on-device storage and direct provider/price fetches. Live signed orders and deal search need the SHADOW backend.
