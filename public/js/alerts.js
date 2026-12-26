import { loadJson, saveJson, toast } from "./core.js";

const KEY = "shadow_alert_config_v5";
const API_ORIGIN = location.hostname.endsWith("github.io")
  ? "https://shadow-v2-kohl.vercel.app"
  : "";

export function getAlertConfig() {
  return {
    telegramToken: "",
    telegramChatId: "",
    whatsapp: "",
    ...loadJson(KEY, {})
  };
}

export function saveAlertConfig(patch) {
  const next = { ...getAlertConfig(), ...patch };
  saveJson(KEY, next);
  return next;
}

export async function sendTelegramAlert(text) {
  const cfg = getAlertConfig();
  if (!cfg.telegramToken || !cfg.telegramChatId) {
    return { ok: false, skipped: true, reason: "Telegram is not configured." };
  }
  try {
    const res = await fetch(`${API_ORIGIN}/api/alerts/telegram`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        token: cfg.telegramToken,
        chatId: cfg.telegramChatId,
        text
      })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.sent) return { ok: true };
  } catch {
    // fall through to direct Bot API for static hosts
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(cfg.telegramToken)}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: cfg.telegramChatId, text })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.ok) return { ok: true };
    return { ok: false, reason: data.description || "Telegram send failed." };
  } catch (err) {
    return { ok: false, reason: err.message || "Telegram unreachable." };
  }
}

export function whatsappUrl(text) {
  const cfg = getAlertConfig();
  const digits = String(cfg.whatsapp || "").replace(/\D/g, "");
  const encoded = encodeURIComponent(text);
  if (digits.length >= 10) return `https://wa.me/${digits}?text=${encoded}`;
  return `https://wa.me/?text=${encoded}`;
}

export function openWhatsAppAlert(text) {
  const url = whatsappUrl(text);
  if (window.ShadowDevice?.openWhatsApp) {
    const cfg = getAlertConfig();
    window.ShadowDevice.openWhatsApp(cfg.whatsapp || "", text);
    return;
  }
  window.open(url, "_blank", "noopener");
}

export async function pingAlert(text, { whatsapp = false } = {}) {
  const tg = await sendTelegramAlert(text);
  if (!tg.ok && !tg.skipped) toast(tg.reason || "Telegram alert failed.");
  if (whatsapp) openWhatsAppAlert(text);
  return tg;
}
