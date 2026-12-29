export function splitSentences(text) {
  return String(text || "")
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?।])\s+/)
    .map((row) => row.trim())
    .filter(Boolean);
}

export function splitParagraphs(text) {
  return String(text || "")
    .split(/\n{2,}/)
    .map((row) => row.trim())
    .filter(Boolean);
}

export function splitChapters(text) {
  const source = String(text || "");
  const parts = source.split(/(?=\n\s*(?:CHAPTER|Chapter|BOOK|PART|अध्याय)\b)/);
  const chapters = parts.map((row) => row.trim()).filter(Boolean);
  return chapters.length ? chapters : [source.trim()].filter(Boolean);
}

export function keyIdeasText(book) {
  const ideas = Array.isArray(book?.ideas) ? book.ideas : [];
  return [book?.title, book?.why, ...ideas].filter(Boolean).join("\n\n");
}

export function listenTextForBook(book, fullText) {
  if (book?.access === "free" && fullText) {
    return { kind: "full", text: String(fullText), license: book.license || "Licensed full text" };
  }
  return {
    kind: "ideas",
    text: keyIdeasText(book),
    license: "SHADOW original key ideas. Copyrighted book text is not read aloud."
  };
}
