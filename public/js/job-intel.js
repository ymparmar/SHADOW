const OTP = /\b(otp|one[\s-]?time password|verification code|login code|do not share|don't share)\b/i;
const JOB_NOISE = /\b(job alert|jobs? for you|recommended jobs?|jobs? you may like|new jobs? match|you appeared in|recent searches|people viewed|hiring now|apply now to|top companies are hiring|job recommendations?)\b/i;
const JOB_KEEP = /\b(application (?:for|submitted|received|incomplete|sent)|applied successfully|submitted successfully|shortlisted|assessment|interview|job offer|offer letter|extending a (?:job )?offer|not moving forward|unfortunately|rejected|rejection|recruiter|आवेदन|इंटरव्यू|साक्षात्कार|शॉर्टलिस्ट|नौकरी का ऑफर|अस्वीकार)\b/i;

export function looksLikeJobNoise(text) {
  return JOB_NOISE.test(String(text || ""));
}

export function classifyJobNotice({ title = "", body = "" } = {}) {
  const text = `${title} ${body}`.trim();
  if (!text || OTP.test(text) || looksLikeJobNoise(text)) return null;
  if (!JOB_KEEP.test(text)) return null;
  return {
    keep: true,
    kind: "job",
    title: String(title || "Job update").slice(0, 120),
    body: String(body || text).slice(0, 280),
    reason: "Job application update",
    status: jobStatus(text),
    company: extractCompany(text),
    role: extractRole(text),
    interviewAt: parseInterviewWhen(text)
  };
}

export function jobStatus(text) {
  const value = String(text || "").toLowerCase();
  if (/\b(job offer|offer letter|extending a (?:job )?offer|नौकरी का ऑफर)\b/.test(value)) return "offer";
  if (/\b(interview|इंटरव्यू|साक्षात्कार)\b/.test(value)) return "interview";
  if (/\b(shortlisted|शॉर्टलिस्ट)\b/.test(value)) return "shortlisted";
  if (/\b(assessment|test link)\b/.test(value)) return "assessment";
  if (/\b(rejected|rejection|not moving forward|unfortunately|अस्वीकार)\b/.test(value)) return "rejected";
  if (/\b(incomplete|action required|complete your application)\b/.test(value)) return "incomplete";
  if (/\b(recruiter|messaged you|sent you a message)\b/.test(value)) return "recruiter";
  if (/\b(submitted|received|applied|आवेदन)\b/.test(value)) return "applied";
  return "update";
}

function cleanField(value) {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text || /^(unknown|n\/a|null)$/i.test(text)) return "";
  return text.slice(0, 80);
}

export function extractRole(text) {
  const value = String(text || "");
  const patterns = [
    /application for\s+(.+?)\s+role\b/i,
    /(?:interview|offer|shortlisted)\s+(?:for|as)\s+(.+?)(?:\s+at|\s+in|\s+with|$)/i,
    /(?:role|position)\s*[:\-]\s*(.+?)(?:\s+at|\s+in|$)/i,
    /(?:पद|रोल)\s*[:\-]?\s*(.+?)(?:\s+में|$)/i
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) return cleanField(match[1]);
  }
  return "";
}

export function extractCompany(text) {
  const value = String(text || "");
  const patterns = [
    /\b(?:role|position)\s+in\s+(.+?)(?:\s+has|\s+was|\.|$)/i,
    /\b(?:at|from|with)\s+([A-Z][\w&.\- ]{1,60}?)(?:\s+has|\s+for|\s+invited|\.|$)/,
    /\b(?:company|कंपनी)\s*[:\-]\s*(.+?)(?:\.|$)/i
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) return cleanField(match[1]);
  }
  return "";
}

export function parseInterviewWhen(text, now = Date.now()) {
  const value = String(text || "");
  if (!/\b(interview|इंटरव्यू|साक्षात्कार)\b/i.test(value)) return null;
  const time = value.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i) || value.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (!time) return null;
  let hour = Number(time[1]);
  const minute = Number(time[2] || 0);
  const meridiem = (time[3] || "").toLowerCase();
  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  if (!meridiem && !value.includes(":")) return null;

  const ist = new Date(new Date(now).toLocaleString("en-US", { timeZone: "Asia/Kolkata" }));
  let year = ist.getFullYear();
  let month = ist.getMonth();
  let day = ist.getDate();
  const named = value.match(/\b(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?\b/i);
  const numeric = value.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b/);
  if (/\btomorrow\b|\bkal\b/i.test(value)) {
    const next = new Date(ist.getTime() + 24 * 60 * 60 * 1000);
    year = next.getFullYear();
    month = next.getMonth();
    day = next.getDate();
  } else if (named) {
    const months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
    month = months[named[2].slice(0, 3).toLowerCase()];
    day = Number(named[1]);
    if (named[3]) year = Number(named[3]);
  } else if (numeric) {
    day = Number(numeric[1]);
    month = Number(numeric[2]) - 1;
    year = Number(numeric[3].length === 2 ? `20${numeric[3]}` : numeric[3]);
  } else if (!/\btoday\b|\baaj\b/i.test(value)) {
    return null;
  }
  const stamp = Date.parse(`${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+05:30`);
  return Number.isFinite(stamp) ? stamp : null;
}

export function applicationKey(company, role) {
  const c = String(company || "").trim().toLowerCase();
  const r = String(role || "").trim().toLowerCase();
  if (!c || !r) return "";
  return `${c}|${r}`;
}

export function upsertJobApplication(apps, notice, at = Date.now()) {
  const rows = Array.isArray(apps) ? [...apps] : [];
  const company = notice.company || "";
  const role = notice.role || "";
  const key = applicationKey(company, role);
  const update = {
    id: notice.id || `job_${at}`,
    status: notice.status || "update",
    title: notice.title || "",
    body: notice.body || "",
    at,
    interviewAt: notice.interviewAt || null
  };
  const existing = key ? rows.find((row) => row.key === key) : null;
  if (existing) {
    const duplicate = (existing.timeline || []).some((item) => item.title === update.title && item.body === update.body && item.status === update.status);
    if (!duplicate) existing.timeline = [update, ...(existing.timeline || [])].slice(0, 40);
    existing.status = update.status;
    existing.updatedAt = at;
    if (update.interviewAt) existing.interviewAt = update.interviewAt;
    return rows;
  }
  rows.unshift({
    id: `app_${at}_${Math.random().toString(36).slice(2, 7)}`,
    key,
    company: company || "Unknown",
    role: role || "Unknown",
    status: update.status,
    source: notice.source || "notification",
    interviewAt: update.interviewAt,
    updatedAt: at,
    timeline: [update]
  });
  return rows;
}
