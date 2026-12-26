import { $ } from "./core.js";

export function closeSheets() {
  document.querySelectorAll(".bottom-sheet").forEach((sheet) => {
    sheet.hidden = true;
  });
  const backdrop = $("#sheetBackdrop");
  if (backdrop) backdrop.hidden = true;
}

export function openSheet(id) {
  closeSheets();
  const sheet = $(id);
  if (!sheet) return;
  sheet.hidden = false;
  const backdrop = $("#sheetBackdrop");
  if (backdrop) backdrop.hidden = false;
}

export function initSheets() {
  $("#sheetBackdrop")?.addEventListener("click", closeSheets);
  document.querySelectorAll("[data-close-sheet]").forEach((btn) => {
    btn.addEventListener("click", closeSheets);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeSheets();
  });
}
