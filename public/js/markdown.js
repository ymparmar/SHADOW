// Safe Markdown renderer — escapes all HTML first to prevent XSS.

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInline(text) {
  // Preserve inline code spans before applying emphasis
  const codeTokens = [];
  let out = text.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = codeTokens.length;
    codeTokens.push("<code>" + code + "</code>");
    return "\x00CODE" + idx + "\x00";
  });

  out = out.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/__(.+?)__/g, "<strong>$1</strong>");
  out = out.replace(/~~(.+?)~~/g, "<del>$1</del>");
  out = out.replace(/(^|[^\w])\*([^\s*](?:[^*]*?[^\s*])?)\*(?!\w)/g, "$1<em>$2</em>");

  return out.replace(/\x00CODE(\d+)\x00/g, (_, i) => codeTokens[Number(i)]);
}

export function renderMarkdown(raw) {
  const source = String(raw || "").replace(/\r\n?/g, "\n");
  const fenceBlocks = [];
  const fenceRe = /```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g;

  const withPlaceholders = source.replace(fenceRe, (_, lang, code) => {
    const idx = fenceBlocks.length;
    const safeLang = escapeHtml(lang || "code");
    const safeCode = escapeHtml(code.replace(/\n$/, ""));
    fenceBlocks.push(
      '<div class="code-block">' +
        '<div class="code-block-head"><span>' + safeLang + '</span>' +
        '<button type="button" class="copy-code-btn">Copy</button></div>' +
        '<pre><code>' + safeCode + '</code></pre></div>'
    );
    return "\n\x00FENCE" + idx + "\x00\n";
  });

  const escaped = escapeHtml(withPlaceholders);
  const lines = escaped.split("\n");
  const html = [];
  let inUl = false;
  let inOl = false;
  let para = [];

  const flushPara = () => {
    if (para.length > 0) {
      html.push("<p>" + renderInline(para.join("<br>")) + "</p>");
      para = [];
    }
  };
  const closeLists = () => {
    if (inUl) { html.push("</ul>"); inUl = false; }
    if (inOl) { html.push("</ol>"); inOl = false; }
  };

  const isTableSep = (value) => /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(value);
  const splitRow = (value) => value.replace(/^\|/, "").replace(/\|$/, "").split("|").map((cell) => cell.trim());

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    if (trimmed.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1].trim())) {
      flushPara();
      closeLists();
      const headers = splitRow(trimmed);
      i += 1;
      const rows = [];
      while (i + 1 < lines.length && lines[i + 1].includes("|") && lines[i + 1].trim()) {
        i += 1;
        rows.push(splitRow(lines[i].trim()));
      }
      const head = "<tr>" + headers.map((cell) => "<th>" + renderInline(cell) + "</th>").join("") + "</tr>";
      const body = rows.map((row) => "<tr>" + row.map((cell) => "<td>" + renderInline(cell) + "</td>").join("") + "</tr>").join("");
      html.push('<div class="table-scroll"><table><thead>' + head + "</thead><tbody>" + body + "</tbody></table></div>");
      continue;
    }

    const fenceMatch = /^\x00FENCE(\d+)\x00$/.exec(trimmed);
    if (fenceMatch) {
      flushPara();
      closeLists();
      html.push(fenceBlocks[Number(fenceMatch[1])]);
      continue;
    }

    if (!trimmed) {
      flushPara();
      closeLists();
      continue;
    }

    const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (heading) {
      flushPara();
      closeLists();
      const lvl = heading[1].length;
      html.push("<h" + lvl + ">" + renderInline(heading[2]) + "</h" + lvl + ">");
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      flushPara();
      closeLists();
      html.push("<hr>");
      continue;
    }

    const quote = /^&gt;\s?(.*)$/.exec(trimmed);
    if (quote) {
      flushPara();
      closeLists();
      html.push("<blockquote>" + renderInline(quote[1]) + "</blockquote>");
      continue;
    }

    const ul = /^[-*]\s+(.+)$/.exec(trimmed);
    if (ul) {
      flushPara();
      if (inOl) { html.push("</ol>"); inOl = false; }
      if (!inUl) { html.push("<ul>"); inUl = true; }
      html.push("<li>" + renderInline(ul[1]) + "</li>");
      continue;
    }

    const ol = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (ol) {
      flushPara();
      if (inUl) { html.push("</ul>"); inUl = false; }
      if (!inOl) { html.push("<ol>"); inOl = true; }
      html.push("<li>" + renderInline(ol[1]) + "</li>");
      continue;
    }

    closeLists();
    para.push(trimmed);
  }

  flushPara();
  closeLists();
  return html.join("");
}

export function stripMarkdown(raw) {
  return String(raw || "")
    .replace(/```[\s\S]*?```/g, " Code block omitted. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/^[-*]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}
