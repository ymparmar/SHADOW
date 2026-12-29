import { $, escapeHtml } from "./core.js";

function hostOf(url) {
  try { return new URL(url, location.href).hostname; } catch { return ""; }
}

export function isInternalUrl(url) {
  const host = hostOf(url);
  if (!host) return true;
  return host === location.hostname || host.endsWith("github.io") || host.endsWith("vercel.app") || host === "localhost";
}

export function openInApp(url, title = "In-app page") {
  const box = $("#inAppBrowser");
  const frame = $("#inAppFrame");
  const label = $("#inAppTitle");
  if (!box || !frame) return;
  box.hidden = false;
  box.dataset.url = url;
  if (label) label.textContent = title;
  frame.removeAttribute("srcdoc");
  frame.src = url;
  const note = $("#inAppNote");
  if (note) note.textContent = "If this site blocks embedding, use the menu to open it externally.";
}

export function closeInApp() {
  const box = $("#inAppBrowser");
  const frame = $("#inAppFrame");
  if (frame) frame.src = "about:blank";
  if (box) box.hidden = true;
}

export function initInAppBrowser() {
  document.addEventListener("click", (event) => {
    const link = event.target.closest("a[href]");
    if (!link) return;
    const href = link.getAttribute("href") || "";
    if (!/^https?:/i.test(href)) return;
    if (link.dataset.external === "1") return;
    if (isInternalUrl(href)) return;
    event.preventDefault();
    openInApp(href, link.textContent.trim() || "In-app page");
  });
  $("#btnInAppClose")?.addEventListener("click", closeInApp);
  $("#btnInAppBack")?.addEventListener("click", closeInApp);
  $("#btnInAppExternal")?.addEventListener("click", () => {
    const url = $("#inAppBrowser")?.dataset.url;
    if (url) window.open(url, "_blank", "noopener");
  });
}

export function inAppLink(url, label) {
  return `<button type="button" class="ghost-btn small" data-inapp="${escapeHtml(url)}">${escapeHtml(label)}</button>`;
}
