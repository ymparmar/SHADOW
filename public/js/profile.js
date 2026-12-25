import { $, loadJson, saveJson, toast } from "./core.js";
import { getAlertConfig, openWhatsAppAlert, saveAlertConfig, sendTelegramAlert } from "./alerts.js";

const EX_KEY = "shadow_exchange_v5";

export function initProfile() {
  const ex = loadJson(EX_KEY, {});
  $("#exName").value = ex.name || "binance";
  $("#exKey").value = ex.key || "";
  $("#exSecret").value = ex.secret || "";
  $("#exLive").checked = Boolean(ex.live);

  const alerts = getAlertConfig();
  $("#tgToken").value = alerts.telegramToken || "";
  $("#tgChat").value = alerts.telegramChatId || "";
  $("#waNumber").value = alerts.whatsapp || "";
  $("#themePick").value = localStorage.getItem("shadow_theme_v5") || "midnight";

  $("#btnSaveExchange").addEventListener("click", () => {
    saveJson(EX_KEY, {
      name: $("#exName").value,
      key: $("#exKey").value.trim(),
      secret: $("#exSecret").value.trim(),
      live: $("#exLive").checked
    });
    toast($("#exLive").checked ? "Live API mode armed locally. Paper engine still runs until orders are wired." : "Exchange settings saved. Paper mode remains default.");
  });

  $("#btnSaveAlerts").addEventListener("click", () => {
    saveAlertConfig({
      telegramToken: $("#tgToken").value.trim(),
      telegramChatId: $("#tgChat").value.trim(),
      whatsapp: $("#waNumber").value.trim()
    });
    toast("Alert config saved on this device.");
  });

  $("#btnTestTelegram").addEventListener("click", async () => {
    saveAlertConfig({
      telegramToken: $("#tgToken").value.trim(),
      telegramChatId: $("#tgChat").value.trim(),
      whatsapp: $("#waNumber").value.trim()
    });
    const result = await sendTelegramAlert("SHADOW v5 test alert — Telegram is connected.");
    toast(result.ok ? "Test alert sent to Telegram." : (result.reason || "Could not send Telegram test."));
  });

  $("#btnTestWhatsApp").addEventListener("click", () => {
    saveAlertConfig({ whatsapp: $("#waNumber").value.trim() });
    openWhatsAppAlert("SHADOW v5 WhatsApp test — alerts are ready.");
  });

  $("#btnOpenByok").addEventListener("click", () => $("#btnSettings").click());
  $("#btnProProfile").addEventListener("click", () => $("#btnPro").click());
  $("#btnVoiceProfile").addEventListener("click", () => $("#btnTts").click());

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
