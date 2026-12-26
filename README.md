# SHADOW v6.0

SHADOW v6.0 is a clean mobile super-app: real AI chat, live crypto paper trading, native Android freeze reminders, INR pulse, and UPI collection.

The Android wrapper in `app/` loads `https://ymparmar.github.io/SHADOW/`. After this release lands on `main`, reinstall the new APK so the home-screen icon and notification channels update.

## What's real in v6.0

1. **Airy 5-tab shell** — Chat, Trade, Freeze, Pulse, Profile. Secondary forms live in bottom sheets.
2. **Real free AI** — Gemini, Groq, OpenRouter, or OpenAI BYOK. No demo replies. Profile → AI Engine → Test Connection shows live latency.
3. **Live paper trading** — Binance/CoinGecko prices, real kline chart, auto-bot with TP/SL/trailing stop/daily guards, price alerts, Telegram/WhatsApp fund requests.
4. **Native Android reminders** — `POST_NOTIFICATIONS`, high-importance channels, `AlarmManager`, and a boot receiver so alerts fire when the app is backgrounded.
5. **Custom adaptive icon** — Android 8+ uses `mipmap-anydpi-v26` plus a transparent foreground, so the home screen shows the SHADOW shield.
6. **Pulse** — hourly PnL, today's ₹ net, frozen reminder count, and habit streak.

## Free AI keys

- Gemini: [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)
- Groq: [https://console.groq.com/keys](https://console.groq.com/keys)
- OpenRouter: [https://openrouter.ai/keys](https://openrouter.ai/keys)
- OpenAI (optional, paid): [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)

Paste the key in **Profile → AI Engine**, then tap **Test Connection**.

## Phone setup

1. Install the latest debug APK from the Android GitHub Actions artifact.
2. Allow notifications when SHADOW asks.
3. Allow exact alarms if Android shows that prompt.
4. Add a free AI key.
5. Optional: Telegram bot token + chat ID, WhatsApp number, UPI ID.

## Run locally

```bash
npm install
cp .env.example .env   # optional server keys
npm start
```

Open [http://localhost:3000](http://localhost:3000).

Health checks:
- `GET /api/health`
- `GET /api/status`
- `GET /api/crypto/prices`
- `GET /api/crypto/klines?symbol=BTCUSDT`
- `POST /api/alerts/telegram`

## Deploy

- **Node / any host**: `npm start`
- **Vercel**: `api/index.js` + `vercel.json`
- **GitHub Pages**: publishes `/` from `main`. Static hosting uses on-device storage and direct provider/price fetches.
