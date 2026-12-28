const LOCAL_VERSION = "7.3.0";
const LOCAL_CODE = 73;
const API_ORIGIN = typeof location !== "undefined" && location.hostname.endsWith("github.io")
  ? "https://shadow-v2-kohl.vercel.app"
  : "";

function parseVersion(value) {
  return String(value || "0")
    .replace(/^v/i, "")
    .split(".")
    .map((part) => Number(part) || 0);
}

export function isNewerVersion(remote, local = LOCAL_VERSION) {
  const a = parseVersion(remote);
  const b = parseVersion(local);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const left = a[i] || 0;
    const right = b[i] || 0;
    if (left > right) return true;
    if (left < right) return false;
  }
  return false;
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

function apkFromRelease(release) {
  const assets = Array.isArray(release?.assets) ? release.assets : [];
  const preferred = assets.find((asset) => /^SHADOW-app-debug\.apk$/i.test(asset?.name || "") && asset?.browser_download_url);
  const apk = preferred || assets.find((asset) => /\.apk$/i.test(asset?.name || "") && asset?.browser_download_url);
  return apk?.browser_download_url || "";
}

function sameVersion(a, b) {
  return !isNewerVersion(a, b) && !isNewerVersion(b, a);
}

export function pickBestUpdate(found = []) {
  if (!found.length) return null;
  const ranked = [...found].sort((a, b) => {
    if (isNewerVersion(a.version, b.version)) return -1;
    if (isNewerVersion(b.version, a.version)) return 1;
    return Number(b.versionCode || 0) - Number(a.versionCode || 0);
  });
  const topVersion = ranked[0].version;
  const tied = found.filter((row) => sameVersion(row.version, topVersion));
  const merged = { ...tied[0] };
  merged.versionCode = Math.max(...tied.map((row) => Number(row.versionCode || 0)));
  const releaseHit = tied.find((row) => row.source === "github-releases" && row.apkUrl);
  const anyApk = tied.find((row) => row.apkUrl);
  merged.apkUrl = (releaseHit || anyApk)?.apkUrl || "";
  const releaseNotes = tied.find((row) => row.source === "github-releases" && row.notes);
  const anyNotes = tied.find((row) => row.notes);
  merged.notes = (releaseNotes || anyNotes)?.notes || "";
  merged.source = (releaseHit || anyApk || tied[0]).source || "local";
  return merged;
}

export async function checkForAppUpdate() {
  const native = window.ShadowNative;
  if (native?.checkForUpdate) {
    try {
      const parsed = JSON.parse(native.checkForUpdate() || "{}");
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      // Fall through to web checks.
    }
  }

  const found = [];
  const sources = [
    `${API_ORIGIN}/api/app/version`,
    "/version.json",
    "https://ymparmar.github.io/SHADOW/version.json"
  ];
  for (const url of sources) {
    try {
      const data = await fetchJson(url);
      if (data?.version) found.push({ ...data, source: url });
    } catch {
      // Try the next real source.
    }
  }
  try {
    const release = await fetchJson("https://api.github.com/repos/ymparmar/SHADOW/releases/latest");
    const version = String(release.tag_name || release.name || "").replace(/^v/i, "");
    if (version) {
      found.push({
        version,
        versionCode: 0,
        notes: release.body || "",
        apkUrl: apkFromRelease(release),
        source: "github-releases"
      });
    }
  } catch {
    // No public release yet.
  }

  const latest = pickBestUpdate(found) || { version: LOCAL_VERSION, versionCode: LOCAL_CODE };
  const newer = isNewerVersion(latest.version, LOCAL_VERSION) || Number(latest.versionCode || 0) > LOCAL_CODE;
  return {
    ok: true,
    localVersion: LOCAL_VERSION,
    localCode: LOCAL_CODE,
    latestVersion: latest.version || LOCAL_VERSION,
    latestCode: Number(latest.versionCode || 0),
    notes: latest.notes || "",
    apkUrl: latest.apkUrl || "",
    updateAvailable: newer,
    source: latest.source || "local"
  };
}

export function startNativeUpdate() {
  try {
    return window.ShadowNative?.downloadAndInstallUpdate?.() || "unavailable";
  } catch {
    return "unavailable";
  }
}

export function nativeUpdateState() {
  try {
    const raw = window.ShadowNative?.getUpdateState?.();
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function banner() {
  return document.getElementById("updateBanner");
}

export async function renderUpdateBanner() {
  const box = banner();
  if (!box) return null;
  const info = await checkForAppUpdate();
  if (!info?.updateAvailable) {
    box.hidden = true;
    box.innerHTML = "";
    return info;
  }
  const native = Boolean(window.ShadowNative?.downloadAndInstallUpdate);
  box.hidden = false;
  box.innerHTML = `
    <div>
      <strong>SHADOW ${info.latestVersion} is ready</strong>
      <small>${info.notes ? String(info.notes).slice(0, 140) : "A newer SHADOW build is available."}</small>
    </div>
    <button type="button" class="primary-btn small" id="btnInstallUpdate">${native ? "Update now" : "Refresh app"}</button>
  `;
  box.querySelector("#btnInstallUpdate")?.addEventListener("click", () => {
    if (native) {
      const result = startNativeUpdate();
      box.querySelector("small").textContent = result === "permission"
        ? "Allow SHADOW to install updates, then tap Update now again."
        : "Downloading the APK inside SHADOW…";
      pollNativeProgress(box);
      return;
    }
    location.reload();
  });
  return info;
}

function pollNativeProgress(box) {
  const timer = setInterval(() => {
    const state = nativeUpdateState();
    if (!state) return;
    const small = box.querySelector("small");
    if (state.status === "downloading") {
      small.textContent = `Downloading APK · ${Math.round(state.progress || 0)}%`;
    } else if (state.status === "installing") {
      small.textContent = "Opening the Android installer…";
      clearInterval(timer);
    } else if (state.status === "error") {
      small.textContent = state.error || "Update failed.";
      clearInterval(timer);
    }
  }, 400);
}

export function initUpdater() {
  renderUpdateBanner();
  setInterval(renderUpdateBanner, 15 * 60 * 1000);
}
