const FILLERS = [
  /\bi(?:'| a)?m thinking of buying\b/gi,
  /\bi want to buy\b/gi,
  /\bi(?:'| a)?m looking to buy\b/gi,
  /\bshould i buy\b/gi,
  /\bbest (?:price|deal|offer)s? (?:for|of|on)\b/gi,
  /\bcompare (?:prices?|deals?) (?:for|of|on)\b/gi,
  /\bfind (?:me )?(?:the )?(?:cheapest|best)\b/gi,
  /\bprice of\b/gi,
  /\bme ye lene ka soch raha? hu[n]?\b/gi,
  /\bme ye lene ka soch rhi hu[n]?\b/gi,
  /\bmujhe ye lena hai\b/gi,
  /\bye lena hai\b/gi,
  /\bkya (?:ye|yeh) lena chahiye\b/gi,
  /\bsasta (?:kahan|kaha) milega\b/gi,
  /\bplease\b/gi,
  /\bfor me\b/gi
];

export function extractProductQuery(raw) {
  let text = String(raw || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[\u0000-\u001f]/g, " ")
    .replace(/[?!.,]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  for (const filler of FILLERS) text = text.replace(filler, " ");
  text = text.replace(/\s+/g, " ").trim();
  if (text.length < 2) {
    text = String(raw || "").replace(/\s+/g, " ").trim();
  }
  return text.slice(0, 80);
}
