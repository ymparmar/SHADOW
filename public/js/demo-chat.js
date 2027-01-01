const PERSONA_LINES = {
  calm: "I'm here, unhurried. Let's sort this one piece at a time.",
  deep_work: "Locked in. Give me the one deliverable that matters in the next block.",
  creative: "Studio lights on. I'll throw a sharper angle at this.",
  strategist: "Let's rank leverage, trade-offs, and the next measurable move."
};

export function demoReply(message, persona = "calm") {
  const text = String(message || "").trim();
  const lead = PERSONA_LINES[persona] || PERSONA_LINES.calm;
  const lower = text.toLowerCase();

  if (/price|btc|eth|trade|pnl/.test(lower)) {
    return `${lead}\n\nOpen the **Trade** tab for live BTC/ETH/SOL prices, paper auto-trade, TP/SL, and alerts. I can help you set risk rules, but I will not pretend a paper fill is a live exchange order.`;
  }
  if (/remind|freeze|forget/.test(lower)) {
    return `${lead}\n\nUse **Freeze** to pin a reminder on every tab. Add a title, repeat interval, and lock it until you tap Done.`;
  }
  if (/upi|income|expense|rupee|₹|money/.test(lower)) {
    return `${lead}\n\n**Money & Focus** tracks today's INR cashflow, builds a UPI payment request, and runs your Pomodoro + habit streaks.`;
  }
  if (/who are you|what can/.test(lower)) {
    return `I'm SHADOW. Core commands work without an AI key: reminders, notes, expenses, opening screens, BTC price, and news.\n\nFull AI chat needs a free key. Open **Profile → AI Engine**, paste a Gemini, Groq, or OpenRouter key, then tap Test Connection.\n\n${lead}`;
  }

  return `${lead}\n\nYou said: *${text.slice(0, 280)}*\n\nHere's a clean next step: write the outcome you want in one sentence, then take the smallest action that makes it real in the next 15 minutes.`;
}

export async function streamDemoReply(message, persona, onDelta, signal) {
  const full = demoReply(message, persona);
  const parts = full.split(/(\s+)/);
  let built = "";
  for (const part of parts) {
    if (signal?.aborted) throw Object.assign(new Error("aborted"), { name: "AbortError" });
    built += part;
    onDelta(part);
    await new Promise((r) => setTimeout(r, 12));
  }
  return built;
}
