import { $, escapeHtml, loadJson, saveJson, toast } from "./core.js";
import { classifyJobNotice, parseInterviewWhen, upsertJobApplication } from "./job-intel.js";
import { inboxItems, saveReminder } from "./daily.js";
import { applyTab } from "./nav.js";

const JOB_KEY = "shadow_job_apps_v87";
const STATUSES = ["applied", "incomplete", "recruiter", "shortlisted", "assessment", "interview", "offer", "rejected", "update"];

function istLabel(at) {
  return new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
}

export function listApplications() {
  try {
    const native = window.AndroidBridge?.getJobTracker?.();
    const rows = native ? JSON.parse(native) : null;
    if (Array.isArray(rows)) return rows;
  } catch { /* browser */ }
  const local = loadJson(JOB_KEY, []);
  return Array.isArray(local) ? local : [];
}

function withInterviewTimes(rows) {
  return rows.map((row) => {
    if (row.interviewAt) return row;
    for (const item of row.timeline || []) {
      const at = parseInterviewWhen(`${item.title || ""} ${item.body || ""}`);
      if (at) return { ...row, interviewAt: at };
    }
    return row;
  });
}

function persist(rows) {
  saveJson(JOB_KEY, rows);
  try { window.AndroidBridge?.saveJobTracker?.(JSON.stringify(rows)); } catch { /* browser */ }
}

export function importSavedJobNotices() {
  let rows = listApplications();
  for (const item of inboxItems()) {
    const job = item.kind === "job" ? item : classifyJobNotice(item);
    if (!job?.keep && item.kind !== "job") continue;
    const notice = job.keep ? job : classifyJobNotice(item);
    if (!notice) continue;
    rows = upsertJobApplication(rows, { ...notice, id: item.id, source: "saved notification" }, Number(item.at) || Date.now());
  }
  persist(rows);
  return rows;
}

function renderJobs() {
  const box = $("#jobList");
  const meta = $("#jobMeta");
  if (!box || !meta) return;
  const rows = withInterviewTimes(listApplications());
  const listener = window.AndroidBridge?.hasNotificationListener?.() === "true";
  if (!window.AndroidBridge) {
    meta.textContent = "Job data stays on this device. Automatic tracking starts in the Android app after notification access is on, and only for newly captured notifications.";
  } else if (!listener) {
    meta.textContent = "Turn on notification access to track new job updates. Existing saved job notifications can be imported below.";
  } else {
    meta.textContent = rows.length ? `${rows.length} application${rows.length === 1 ? "" : "s"} saved on this phone.` : "No applications yet. New job notifications will appear here.";
  }
  box.innerHTML = rows.map((row) => `
    <article class="smart-card" data-job-id="${escapeHtml(row.id)}">
      <div class="ai-card-top">
        <span class="ai-source-name">${escapeHtml(row.company || "Unknown")}</span>
        <span class="ai-cat">${escapeHtml(row.status || "update")}</span>
      </div>
      <h3>${escapeHtml(row.role || "Unknown")}</h3>
      <p class="muted">Updated ${escapeHtml(istLabel(row.updatedAt || Date.now()))} IST</p>
      <ol class="job-timeline">
        ${(row.timeline || []).map((item) => `<li><small>${escapeHtml(istLabel(item.at))} IST · ${escapeHtml(item.status || "update")}</small><div>${escapeHtml(item.title || item.body || "Update")}</div></li>`).join("")}
      </ol>
      <div class="action-row">
        <button type="button" class="ghost-btn small" data-job-edit="${escapeHtml(row.id)}">Edit</button>
        <button type="button" class="ghost-btn small" data-job-delete="${escapeHtml(row.id)}">Delete</button>
        ${row.interviewAt ? `<button type="button" class="primary-btn small" data-job-remind="${escapeHtml(row.id)}">Add interview reminder</button>` : ""}
      </div>
    </article>
  `).join("") || `<div class="empty-state"><strong>No job applications yet.</strong><p>SHADOW starts empty. Add one yourself, or allow notification access so new job updates can be saved on this phone.</p></div>`;
}

function fillForm(row) {
  $("#jobCompany").value = row?.company && row.company !== "Unknown" ? row.company : "";
  $("#jobRole").value = row?.role && row.role !== "Unknown" ? row.role : "";
  $("#jobStatus").value = row?.status || "applied";
  $("#jobEditId").value = row?.id || "";
}

export function addApplication({ company, role, status = "applied" }) {
  const rows = listApplications();
  const next = upsertJobApplication(rows, {
    company: String(company || "").trim(),
    role: String(role || "").trim(),
    status,
    title: "Added manually",
    body: "",
    source: "manual"
  });
  persist(next);
  renderJobs();
  return next[0];
}

export function initJobs() {
  importSavedJobNotices();
  renderJobs();
  $("#jobForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const company = $("#jobCompany")?.value.trim() || "";
    const role = $("#jobRole")?.value.trim() || "";
    const status = $("#jobStatus")?.value || "applied";
    const editId = $("#jobEditId")?.value || "";
    if (!company && !role) {
      toast("Enter a company or role. Leave a field blank if it is unknown.");
      return;
    }
    let rows = listApplications();
    if (editId) {
      rows = rows.map((row) => row.id === editId ? {
        ...row,
        company: company || "Unknown",
        role: role || "Unknown",
        status,
        key: company && role ? `${company.toLowerCase()}|${role.toLowerCase()}` : "",
        updatedAt: Date.now()
      } : row);
      persist(rows);
    } else {
      addApplication({ company, role, status });
    }
    fillForm(null);
    renderJobs();
    toast("Application saved on this device.");
  });
  $("#btnJobImport")?.addEventListener("click", () => {
    importSavedJobNotices();
    renderJobs();
    toast("Imported job updates already saved on this device.");
  });
  $("#jobList")?.addEventListener("click", (event) => {
    const edit = event.target.closest("[data-job-edit]");
    const del = event.target.closest("[data-job-delete]");
    const remind = event.target.closest("[data-job-remind]");
    const rows = withInterviewTimes(listApplications());
    if (edit) {
      fillForm(rows.find((row) => row.id === edit.dataset.jobEdit));
      return;
    }
    if (del) {
      persist(rows.filter((row) => row.id !== del.dataset.jobDelete));
      renderJobs();
      toast("Application deleted.");
      return;
    }
    if (remind) {
      const row = rows.find((item) => item.id === remind.dataset.jobRemind);
      if (!row?.interviewAt) return;
      saveReminder({ title: `Interview: ${row.role} at ${row.company}`, at: row.interviewAt });
      toast("Interview reminder saved.");
    }
  });
  window.addEventListener("shadow:tab", (event) => {
    if (event.detail === "jobs") {
      importSavedJobNotices();
      renderJobs();
    }
  });
}

export function openJobs() {
  applyTab("jobs");
  renderJobs();
}

export function jobsSummary() {
  const rows = listApplications();
  if (!rows.length) return "No job applications are saved yet.";
  return rows.slice(0, 8).map((row) => `${row.company} · ${row.role} · ${row.status}`).join("\n");
}

export { STATUSES };
