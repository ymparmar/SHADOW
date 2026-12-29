const URL_RE = /https?:\/\/(?:www\.)?instagram\.com\/(?:p|reel|reels|tv)\/[A-Za-z0-9_-]+\/?/i;

export function extractInstagramUrl(text) {
  const match = String(text || "").match(URL_RE);
  return match ? match[0].replace(/\/?$/, "/") : "";
}

export function kindFromUrl(url) {
  const value = String(url || "");
  if (/\/reel\//i.test(value) || /\/reels\//i.test(value)) return "reel";
  if (/\/tv\//i.test(value)) return "video";
  return "post";
}

function decodeMaybeMojibake(value) {
  const text = String(value || "");
  if (!/[ÃÂ]/.test(text)) return text;
  try {
    return decodeURIComponent(escape(text));
  } catch {
    return text;
  }
}

function labelValue(record, names) {
  const labels = Array.isArray(record?.label_values) ? record.label_values : [];
  for (const row of labels) {
    const label = String(row?.label || "").toLowerCase();
    if (names.some((name) => label.includes(name))) {
      return decodeMaybeMojibake(row?.href || row?.value || "");
    }
  }
  return "";
}

function fromLegacy(record) {
  const saved = record?.string_map_data?.["Saved on"] || record?.string_map_data?.saved_on;
  const url = extractInstagramUrl(saved?.href || record?.href || "");
  if (!url) return null;
  return {
    url,
    author: decodeMaybeMojibake(record?.title || ""),
    caption: "",
    savedAt: saved?.timestamp ? new Date(Number(saved.timestamp) * 1000).toISOString() : null,
    kind: kindFromUrl(url)
  };
}

function fromLabelValues(record) {
  const url = extractInstagramUrl(
    labelValue(record, ["url", "href", "link", "网址"]) || JSON.stringify(record)
  );
  if (!url) return null;
  const ts = Number(record?.timestamp);
  return {
    url,
    author: decodeMaybeMojibake(record?.title || labelValue(record, ["title", "owner", "username", "标题"])),
    caption: decodeMaybeMojibake(labelValue(record, ["caption", "配文"])),
    savedAt: Number.isFinite(ts) && ts > 0 ? new Date(ts * (ts < 1e12 ? 1000 : 1)).toISOString() : null,
    kind: kindFromUrl(url)
  };
}

export function parseInstagramSavedExport(raw) {
  const data = typeof raw === "string" ? JSON.parse(raw) : raw;
  const rows = [];
  const push = (item, collection = "") => {
    if (!item?.url) return;
    rows.push({ ...item, collection });
  };

  const media = Array.isArray(data?.saved_saved_media) ? data.saved_saved_media : Array.isArray(data) ? data : [];
  for (const record of media) {
    push(fromLegacy(record) || fromLabelValues(record));
  }

  const collections = data?.saved_saved_collections || data?.saved_collections || [];
  if (Array.isArray(collections)) {
    for (const collection of collections) {
      const name = decodeMaybeMojibake(collection?.title || collection?.name || "");
      const items = collection?.media || collection?.items || collection?.string_list_data || [];
      if (Array.isArray(items)) {
        for (const record of items) {
          push(fromLegacy(record) || fromLabelValues(record) || {
            url: extractInstagramUrl(record?.href || record?.value || ""),
            author: "",
            caption: "",
            savedAt: record?.timestamp ? new Date(Number(record.timestamp) * 1000).toISOString() : null,
            kind: kindFromUrl(record?.href || "")
          }, name);
        }
      }
    }
  }

  const seen = new Set();
  return rows.filter((row) => {
    if (!row.url || seen.has(row.url)) return false;
    seen.add(row.url);
    return true;
  });
}

export function categorizeSaved(item) {
  const hay = `${item.caption || ""} ${item.author || ""} ${item.note || ""} ${item.url || ""}`.toLowerCase();
  if (/\b(recipe|food|cook|biryani|khana)\b/.test(hay)) return "food";
  if (/\b(travel|trip|goa|flight|hotel)\b/.test(hay)) return "travel";
  if (/\b(workout|gym|fitness|yoga)\b/.test(hay)) return "fitness";
  if (/\b(code|ai|startup|finance|invest|crypto)\b/.test(hay)) return "learn";
  if (item.kind === "reel") return "reel";
  return "saved";
}
