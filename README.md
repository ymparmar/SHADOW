# SHADOW v7.0

SHADOW v7.0 is the full-automation and bug-fix release: dark Crypto Desk candles, real Android heads-up notifications, automatic paper/live trading, Auto-UPI capture, and monthly Telegram/WhatsApp expense reports.

The Android wrapper in `app/` loads `https://ymparmar.github.io/SHADOW/`. After this release lands on `main`, reinstall the new APK so notification channels, Auto-UPI access, background Auto-Trade, and the home-screen icon update.

## What's real in v7.0

1. **Crypto Desk contrast** — coin rows use a dark obsidian surface with white prices and emerald/coral 24h badges. The chart draws true OHLC candlesticks from Binance `/api/v3/klines`.
2. **Native Android alerts** — Enable Notifications requests `POST_NOTIFICATIONS` on the UI thread, and Test Alert fires a real high-importance heads-up notification into the status bar.
3. **Auto-Trade Bot** — Paper Mode scans every 15s with RSI/momentum/dip logic, auto-opens and auto-closes on TP/SL, shows Last Scan / Next Scan / Bot Status, and pings Telegram. Real Live Exchange Mode sends HMAC-signed Binance/Bybit/CoinDCX orders through `POST /api/trade/live-order` with max-order and daily-loss guards. On the Android app, Auto-Trade ON starts a 24×7 foreground service so scans continue after you leave SHADOW or lock the phone.
4. **Auto-UPI Tracker** — Android `NotificationListenerService` parses GPay, PhonePe, Paytm, BHIM, Amazon Pay, HDFC, SBI, ICICI, Axis, and Kotak alerts into Pulse cashflow.
5. **Monthly expense reports** — Pulse shows month spent/income/net/count, with Telegram auto-send plus Send Report Now for Telegram and WhatsApp.

## Free AI keys

- Gemini: [https://aistudio.google.com/apikey](https://aistudio.google.com/apikey)
- Groq: [https://console.groq.com/keys](https://console.groq.com/keys)
- OpenRouter: [https://openrouter.ai/keys](https://openrouter.ai/keys)
- OpenAI (optional, paid): [https://platform.openai.com/api-keys](https://platform.openai.com/api-keys)

Paste the key in **Profile → AI Engine**, then tap **Test Connection**.

## Phone setup

1. Install the latest APK from the Android GitHub Actions artifacts (`assembleDebug` and `assembleRelease`).
2. Tap **Enable Notifications** and allow the Android permission dialog.
3. Tap **Enable Auto-UPI Tracker** and turn on SHADOW in notification access.
4. Allow exact alarms if Android shows that prompt.
5. Keep Auto-Trade ON, allow the persistent SHADOW Auto-Trade notification, and exempt SHADOW from battery optimization so background scans continue with the screen locked.
6. Add a free AI key.
7. Optional: Telegram bot token + chat ID, WhatsApp number, UPI ID, trade-only exchange keys.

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
- `POST /api/trade/live-order`

## Deploy

- **Node / any host**: `npm start`
- **Vercel**: `api/index.js` + `vercel.json`
- **GitHub Pages**: publishes `/` from `main`. Static hosting uses on-device storage and direct provider/price fetches. Live signed orders need the SHADOW backend.
