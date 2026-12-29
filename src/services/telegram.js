const TOKEN_RE = /^\d{6,12}:[A-Za-z0-9_-]{20,80}$/;
const CHAT_RE = /^-?\d{5,20}$|^@[A-Za-z0-9_]{4,64}$/;

export function sanitizeTelegramToken(raw) {
  if (typeof raw !== "string") return "";
  const token = raw.trim();
  return TOKEN_RE.test(token) ? token : "";
}

export function sanitizeTelegramChatId(raw) {
  if (typeof raw !== "string" && typeof raw !== "number") return "";
  const chatId = String(raw).trim();
  return CHAT_RE.test(chatId) ? chatId : "";
}

export function sanitizeAlertText(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 3500);
}

export async function sendTelegramMessage({ token, chatId, text }) {
  const cleanToken = sanitizeTelegramToken(token);
  const cleanChat = sanitizeTelegramChatId(chatId);
  const cleanText = sanitizeAlertText(text);
  if (!cleanToken) {
    throw Object.assign(new Error("A valid Telegram bot token is required."), { status: 400 });
  }
  if (!cleanChat) {
    throw Object.assign(new Error("A valid Telegram chat ID is required."), { status: 400 });
  }
  if (!cleanText) {
    throw Object.assign(new Error("Alert text cannot be empty."), { status: 400 });
  }

  const url = `https://api.telegram.org/bot${cleanToken}/sendMessage`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: cleanChat,
      text: cleanText,
      disable_web_page_preview: true
    })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) {
    const description = typeof data.description === "string" ? data.description : `Telegram HTTP ${res.status}`;
    throw Object.assign(new Error(description), { status: 502 });
  }
  return {
    ok: true,
    messageId: data.result?.message_id || null
  };
}
