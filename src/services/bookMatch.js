export function normalizeTitle(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function titlesMatch(expected, actual) {
  const left = normalizeTitle(expected);
  const right = normalizeTitle(actual);
  if (!left || !right) return false;
  if (left === right) return true;
  if (left.includes(right) || right.includes(left)) return true;
  const leftWords = new Set(left.split(" ").filter((word) => word.length > 2));
  const rightWords = right.split(" ").filter((word) => word.length > 2);
  if (!leftWords.size || !rightWords.length) return false;
  const hits = rightWords.filter((word) => leftWords.has(word)).length;
  return hits >= Math.min(2, leftWords.size) && hits / leftWords.size >= 0.5;
}

export function pickOpenLibraryDoc(docs, title, author) {
  const authorKey = normalizeTitle(author).split(" ").filter((word) => word.length > 2);
  for (const doc of docs || []) {
    if (!doc?.title || !doc?.cover_i) continue;
    if (!titlesMatch(title, doc.title)) continue;
    const names = normalizeTitle((doc.author_name || []).join(" "));
    if (authorKey.length && names && !authorKey.some((word) => names.includes(word))) continue;
    return doc;
  }
  return null;
}
