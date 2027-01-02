const OTP = /\b(otp|one[\s-]?time password|verification code|login code|do not share|don't share)\b/i;
const JOB_NOISE = /\b(job alert|jobs? for you|recommended jobs?|jobs? you may like|new jobs? match|you appeared in|recent searches|people viewed|hiring now|apply now to|top companies are hiring|job recommendations?|reviews?\s*&\s*salaries|interview questions|how to answer|tell me about a time|weekly newsletter|read reviews)\b/i;
const JOB_KEEP = /\b(application (?:for|to|submitted|received|incomplete|sent)|applied for|you applied|applications were sent|applied successfully|submitted successfully|successfully submitted|has been submitted|complete your application|shortlisted|assessment|interview invitation|interview scheduled|job offer|offer letter|extending a (?:job )?offer|not moving forward|unfortunately|rejected|rejection|recruiter|hr wants to connect|interested in connecting|आवेदन|इंटरव्यू|साक्षात्कार|शॉर्टलिस्ट|नौकरी का ऑफर|अस्वीकार)\b/i;
const JOB_CONTEXT = /\b(application|applied|naukri|wellfound|apna|linkedin|recruiter|interview|job opening|opening for)\b/i;
const PAYMENT = /\b(debited|credited|upi|paid|withdrawn|imps|neft)\b/i;

export function looksLikeJobNoise(text) {
  return JOB_NOISE.test(String(text || ""));
}

export function looksLikeJobContext(text) {
  const value = String(text || "");
  return JOB_CONTEXT.test(value) && !PAYMENT.test(value);
}

export function noticeFingerprint(notice = {}) {
  if (notice.id) return `id:${notice.id}`;
  return `text:${String(notice.title || "").trim()}|${String(notice.body || "").trim()}`;
}

export function classifyJobNotice({ title = "", body = "" } = {}) {
  const parsed = parseJobNotice({ title, body });
  if (!parsed) return null;
  const first = parsed.applications[0] || { company: "", role: "" };
  return {
    keep: true,
    kind: "job",
    title: String(title || "Job update").slice(0, 120),
    body: String(body || `${title} ${body}`).slice(0, 280),
    reason: "Job application update",
    status: parsed.status,
    company: first.company,
    role: first.role,
    applications: parsed.applications,
    interviewAt: parseInterviewWhen(`${title} ${body}`)
  };
}

export function parseJobNotice({ title = "", body = "" } = {}) {
  const text = `${title} ${body}`.trim();
  if (!text || OTP.test(text) || looksLikeJobNoise(text) || !JOB_KEEP.test(text)) return null;
  const status = jobStatus(text);
  const applications = splitApplications(text);
  return { status, applications };
}

function splitApplications(text) {
  const openings = [...text.matchAll(/opening for\s+(.+?)(?:\s+\.\.\.|\s{2,}|\s+at\s+|$)/gi)];
  const companies = [...text.matchAll(/\b([A-Z][\w&.\- ]{2,60}?(?:Services|Consultancy|Limited|Ltd|Pvt|Company|Technologies|Solutions))\b/g)];
  if (openings.length > 1 && companies.length >= openings.length) {
    return openings.map((match, index) => ({
      role: cleanField(match[1]),
      company: cleanField(companies[index]?.[1] || "")
    }));
  }
  const company = extractCompany(text);
  const role = extractRole(text) || cleanField(openings[0]?.[1] || "");
  return [{ company, role }];
}

export function jobStatus(text) {
  const value = String(text || "").toLowerCase();
  if (/\b(job offer|offer letter|extending a (?:job )?offer|नौकरी का ऑफर)\b/.test(value)) return "offer";
  if (/\b(interview invitation|interview scheduled|invite(?:d)? (?:you )?to interview|इंटरव्यू|साक्षात्कार)\b/.test(value)) return "interview";
  if (/\b(shortlisted|शॉर्टलिस्ट)\b/.test(value)) return "shortlisted";
  if (/\b(assessment|test link)\b/.test(value)) return "assessment";
  if (/\b(rejected|rejection|not moving forward|unfortunately|अस्वीकार)\b/.test(value)) return "rejected";
  if (/\b(incomplete|complete your application)\b/.test(value)) return "incomplete";
  if (/\b(recruiter|hr wants to connect|interested in connecting|messaged you|sent you a message)\b/.test(value)) return "recruiter";
  if (/\b(submitted|received|applied|applications were sent|आवेदन)\b/.test(value)) return "applied";
  return "update";
}

function cleanField(value) {
  const text = String(value || "").replace(/\s+/g, " ").replace(/[.…]+$/, "").trim();
  if (!text || /^(unknown|n\/a|null)$/i.test(text)) return "";
  return text.slice(0, 80);
}

export function extractRole(text) {
  const value = String(text || "");
  const company = extractCompany(value);
  const patterns = [
    /application for\s+(.+?)\s+(?:role|job)\b/i,
    /complete your application for\s+(.+?)\s+job\b/i,
    /for the\s+(.+?)\s+position\b/i,
    /for\s+(.+?)\s+application\b/i,
    /opening for\s+(.+?)(?:\s+\.\.\.|\s+at\s+|$)/i,
    /(?:interview|offer|shortlisted)\s+(?:for|as)\s+(.+?)(?:\s+at|\s+in|\s+with|$)/i,
    /(?:role|position)\s*[:\-]\s*(.+?)(?:\s+at|\s+in|$)/i,
    /(?:पद|रोल)\s*[:\-]?\s*(.+?)(?:\s+में|$)/i
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) return cleanField(match[1]);
  }
  if (company) {
    const wellfound = value.match(new RegExp(`submitted!\\s+(.+?)\\s+${escapeRegExp(company)}`, "i"));
    if (wellfound) return cleanField(wellfound[1]);
  }
  return "";
}

export function extractCompany(text) {
  const value = String(text || "");
  const patterns = [
    /application to\s+(.+?)\s+successfully/i,
    /hr team at\s+(.+?)\s+viewed/i,
    /\b(?:role|position|job)\s+(?:in|at)\s+(.+?)(?:\s+has|\s+was|\.|$)/i,
    /positions filling fast at\s+(.+?)(?:\.|$)/i,
    /\b(?:at|from|with)\s+([A-Z][\w&.\- ]{1,60}?)(?:\s+has|\s+for|\s+invited|\s+viewed|\.|$)/,
    /\b(?:company|कंपनी)\s*[:\-]\s*(.+?)(?:\.|$)/i,
    /\b([A-Z][\w&.\- ]{2,60}?(?:Services|Consultancy|Limited|Ltd))\b/
  ];
  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) return cleanField(match[1]);
  }
  return "";
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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
  if (!c || !r || c === "unknown" || r === "unknown") return "";
  return `${c}|${r}`;
}

function timelineHas(rows, notice) {
  const fingerprint = noticeFingerprint(notice);
  const title = String(notice.title || "");
  const body = String(notice.body || "");
  const key = applicationKey(notice.company, notice.role);
  return rows.some((row) => {
    const sameApplication = !key || !row.key || row.key === key;
    if (!sameApplication) return false;
    return (row.timeline || []).some((item) => (
      (item.fingerprint && item.fingerprint === fingerprint)
      || (item.id && notice.id && item.id === notice.id)
      || (title && body && item.title === title && item.body === body)
    ));
  });
}

export function consolidateJobApplications(apps) {
  const rows = [];
  for (const row of Array.isArray(apps) ? apps : []) {
    const key = applicationKey(row.company, row.role);
    const first = (row.timeline || [])[0] || {};
    const twin = rows.find((item) => {
      if (key && item.key === key) return true;
      const other = (item.timeline || [])[0] || {};
      return !key && first.title && first.title === other.title && first.body === other.body;
    });
    if (!twin) {
      rows.push({ ...row, key, timeline: [...(row.timeline || [])] });
      continue;
    }
    for (const item of row.timeline || []) {
      const duplicate = twin.timeline.some((prev) => prev.title === item.title && prev.body === item.body && prev.status === item.status);
      if (!duplicate) twin.timeline.push(item);
    }
  }
  return rows;
}

export function upsertJobApplication(apps, notice, at = Date.now(), options = {}) {
  const rows = consolidateJobApplications(apps);
  const dismissed = new Set(options.dismissed || []);
  const fingerprint = noticeFingerprint(notice);
  if (dismissed.has(fingerprint) || (notice.id && dismissed.has(`id:${notice.id}`))) return rows;
  if (timelineHas(rows, notice)) return rows;

  const pieces = Array.isArray(notice.applications) && notice.applications.length
    ? notice.applications
    : [{ company: notice.company || "", role: notice.role || "" }];

  for (const piece of pieces) {
    const company = piece.company || "";
    const role = piece.role || "";
    const key = applicationKey(company, role);
    const update = {
      id: notice.id || `job_${at}`,
      fingerprint,
      status: notice.status || "update",
      title: notice.title || "",
      body: notice.body || "",
      at,
      interviewAt: notice.interviewAt || null
    };
    const existing = key
      ? rows.find((row) => row.key === key)
      : rows.find((row) => !row.key && (row.timeline || []).some((item) => item.title === update.title && item.body === update.body));
    if (existing) {
      existing.timeline = [update, ...(existing.timeline || [])].slice(0, 40);
      if (!existing.manual) existing.status = update.status;
      existing.updatedAt = Math.max(Number(existing.updatedAt) || 0, at);
      if (update.interviewAt) existing.interviewAt = update.interviewAt;
      continue;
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
  }
  return rows;
}
