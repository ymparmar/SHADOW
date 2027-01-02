import { $, loadJson, saveJson, toast } from "./core.js";
import { getAlertConfig, openWhatsAppAlert, saveAlertConfig, sendTelegramAlert } from "./alerts.js";
import { PROVIDERS, getAiConfig, saveAiConfig, testAiConnection } from "./ai-client.js";
import { openSheet } from "./sheets.js";
import { syncNativeAutoTrade } from "./trade.js";
import { checkForAppUpdate, renderUpdateBanner, startNativeUpdate } from "./updater.js";
import { TELEGRAM_TOGGLES } from "./pi-telegram.js";

const PI_TG_KEY = "shadow_pi_telegram_v86";

function piTelegramToggles() {
  return { morning: true, live: true, nudge: true, evening: true, weekly: true, wrapped: true, inbox: true, actions: true, ...loadJson(PI_TG_KEY, {}) };
}

function renderPiTelegram() {
  const alerts = getAlertConfig();
  const status = $("#piTgStatus");
  const box = $("#piTgToggles");
  let native = null;
  try { native = JSON.parse(window.AndroidBridge?.telegramStatus?.() || "null"); } catch { native = null; }
  const connected = Boolean(native?.connected || (alerts.telegramToken && alerts.telegramChatId));
  if (status) {
    status.textContent = connected
      ? "Using your connected Telegram bot."
      : "Save the existing Telegram token and chat ID above. P.I. will use that same bot.";
  }
  const toggles = native?.toggles || piTelegramToggles();
  if (box) {
    box.innerHTML = TELEGRAM_TOGGLES.map((key) => {
      const on = toggles[key] !== false;
      return `<div class="row" style="justify-content:space-between;margin-top:10px"><p>${key}</p><button class="switch ${on ? "on" : ""}" data-pi-tg="${key}" aria-pressed="${on}"><i></i></button></div>`;
    }).join("");
  }
}

const EX_KEY = "shadow_exchange_v6";

function fillModels(provider, selected) {
  const models = PROVIDERS[provider]?.models || [];
  $("#aiModel").innerHTML = models.map((m) => `<option value="${m}">${m}</option>`).join("");
  if (selected && models.includes(selected)) $("#aiModel").value = selected;
  $("#aiKeyHelp").textContent = PROVIDERS[provider]?.help || "";
}

export function initProfile() {
  const savedAlerts = getAlertConfig();
  if (savedAlerts.telegramToken && savedAlerts.telegramChatId) {
    try {
      window.AndroidBridge?.syncUpiAlerts?.(JSON.stringify({
        telegramToken: savedAlerts.telegramToken,
        telegramChatId: savedAlerts.telegramChatId
      }));
    } catch { /* browser preview */ }
  }
  renderPiTelegram();
  $("#piTgToggles")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-pi-tg]");
    if (!btn) return;
    const on = !btn.classList.contains("on");
    const next = { ...piTelegramToggles(), [btn.dataset.piTg]: on };
    saveJson(PI_TG_KEY, next);
    try { window.AndroidBridge?.telegramToggle?.(btn.dataset.piTg, on ? "true" : "false"); } catch { /* browser preview */ }
    renderPiTelegram();
  });
  const cfg = getAiConfig();
  $("#aiProvider").value = cfg.provider;
  $("#aiKey").value = cfg.key;
  fillModels(cfg.provider, cfg.model);

  const ex = loadJson(EX_KEY, loadJson("shadow_exchange_v5", {}));
  $("#exName").value = ex.name || "binance";
  $("#exKey").value = ex.key || "";
  $("#exSecret").value = ex.secret || "";
  $("#exLive").checked = Boolean(ex.live);

  const alerts = getAlertConfig();
  $("#tgToken").value = alerts.telegramToken || "";
  $("#tgChat").value = alerts.telegramChatId || "";
  $("#waNumber").value = alerts.whatsapp || "";
  $("#themePick").value = localStorage.getItem("shadow_theme_v5") || "midnight";
  if ($("#appearancePick")) $("#appearancePick").value = localStorage.getItem("shadow_appearance_v80") || "system";

  $("#aiProvider").addEventListener("change", () => fillModels($("#aiProvider").value));
  $("#btnSaveAi").addEventListener("click", () => {
    saveAiConfig({
      provider: $("#aiProvider").value,
      key: $("#aiKey").value.trim(),
      model: $("#aiModel").value
    });
    window.AndroidBridge?.syncAiForReplies?.($("#aiProvider").value, $("#aiKey").value.trim(), $("#aiModel").value);
    window.dispatchEvent(new CustomEvent("shadow:ai"));
    toast("AI Engine saved on this device.");
  });
  $("#btnTestAi").addEventListener("click", async () => {
    saveAiConfig({
      provider: $("#aiProvider").value,
      key: $("#aiKey").value.trim(),
      model: $("#aiModel").value
    });
    $("#aiTestResult").textContent = "Testing live connection…";
    try {
      const result = await testAiConnection();
      $("#aiTestResult").textContent = `Live · ${result.provider} · ${result.model} · ${result.latencyMs} ms`;
      window.dispatchEvent(new CustomEvent("shadow:ai"));
    } catch (err) {
      $("#aiTestResult").textContent = err.message || "Connection failed.";
    }
  });

  $("#btnOpenExchangeSheet").addEventListener("click", () => openSheet("#exchangeSheet"));
  $("#btnSaveExchange").addEventListener("click", () => {
    saveJson(EX_KEY, {
      name: $("#exName").value,
      key: $("#exKey").value.trim(),
      secret: $("#exSecret").value.trim(),
      live: $("#exLive").checked
    });
    window.dispatchEvent(new CustomEvent("shadow:pulse"));
    syncNativeAutoTrade(true);
    toast($("#exLive").checked ? "Exchange keys saved. Arm Real Live Exchange Mode on the Trade tab to send signed orders." : "Exchange settings saved. Paper mode remains default.");
  });

  $("#btnSaveAlerts").addEventListener("click", () => {
    saveAlertConfig({
      telegramToken: $("#tgToken").value.trim(),
      telegramChatId: $("#tgChat").value.trim(),
      whatsapp: $("#waNumber").value.trim()
    });
    syncNativeAutoTrade(false);
    try {
      window.AndroidBridge?.syncUpiAlerts?.(JSON.stringify({
        telegramToken: $("#tgToken").value.trim(),
        telegramChatId: $("#tgChat").value.trim()
      }));
    } catch { /* browser preview */ }
    toast("Alert config saved on this device.");
    renderPiTelegram();
  });

  $("#btnTestTelegram").addEventListener("click", async () => {
    saveAlertConfig({
      telegramToken: $("#tgToken").value.trim(),
      telegramChatId: $("#tgChat").value.trim(),
      whatsapp: $("#waNumber").value.trim()
    });
    const result = await sendTelegramAlert("SHADOW test alert — Telegram is connected.");
    toast(result.ok ? "Test alert sent to Telegram." : (result.reason || "Could not send Telegram test."));
  });

  $("#btnTestWhatsApp").addEventListener("click", () => {
    saveAlertConfig({ whatsapp: $("#waNumber").value.trim() });
    openWhatsAppAlert("SHADOW WhatsApp test — alerts are ready.");
  });

  $("#btnVoiceProfile").addEventListener("click", () => {
    $("#btnTts")?.click();
    const on = $("#btnTts")?.getAttribute("aria-pressed") === "true";
    $("#btnVoiceProfile").classList.toggle("on", on);
    $("#btnVoiceProfile").setAttribute("aria-pressed", String(on));
  });

  $("#btnCheckUpdate")?.addEventListener("click", async () => {
    const status = $("#updateStatus");
    if (status) status.textContent = "Checking GitHub Releases and version.json…";
    const info = await checkForAppUpdate();
    await renderUpdateBanner();
    const installBtn = $("#btnInstallUpdateProfile");
    if (!info?.updateAvailable) {
      if (status) status.textContent = `SHADOW ${info?.localVersion || "8.6.12"} is current.`;
      if (installBtn) installBtn.hidden = true;
      toast("SHADOW is up to date.");
      return;
    }
    if (status) status.textContent = `SHADOW ${info.latestVersion} is available. ${info.apkUrl ? "APK download is ready." : "No APK asset is published yet."}`;
    if (installBtn) installBtn.hidden = false;
  });
  $("#btnInstallUpdateProfile")?.addEventListener("click", () => {
    if (window.ShadowNative?.downloadAndInstallUpdate) {
      const result = startNativeUpdate();
      toast(result === "permission" ? "Allow SHADOW to install updates." : "Downloading the APK inside SHADOW…");
      return;
    }
    location.reload();
  });

  $("#themePick").addEventListener("change", (e) => {
    const theme = e.target.value;
    localStorage.setItem("shadow_theme_v5", theme);
    document.documentElement.setAttribute("data-theme", theme);
  });

  const deviceStatus = $("#deviceStatus");
  document.querySelectorAll("[data-app]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!window.ShadowDevice) {
        deviceStatus.textContent = "Open SHADOW from its Android app to use phone controls.";
        return;
      }
      deviceStatus.textContent = window.ShadowDevice.openApp(button.dataset.app);
    });
  });
  document.querySelectorAll("[data-setting]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!window.ShadowDevice) {
        deviceStatus.textContent = "Open SHADOW from its Android app to use phone controls.";
        return;
      }
      deviceStatus.textContent = window.ShadowDevice.openSettings(button.dataset.setting);
    });
  });
  if (window.ShadowDevice) deviceStatus.textContent = "Native phone controls connected.";
}
