const LEARN_CRON_SCHEDULE = "0 2 * * *";

function header(headers, name) {
  if (!headers) return "";
  const direct = headers[name] ?? headers[name.toLowerCase()];
  return String(direct || "");
}

export function cronAuthorized(headers, env = process.env) {
  const secret = String(env.CRON_SECRET || "").trim();
  const authorization = header(headers, "authorization");
  if (secret) return authorization === `Bearer ${secret}`;

  // Vercel cron sends user-agent vercel-cron/1.0 and x-vercel-cron-schedule.
  // It does not send Authorization unless CRON_SECRET is configured.
  // A bare x-vercel-cron header from a normal client is not enough.
  const userAgent = header(headers, "user-agent").toLowerCase();
  const schedule = header(headers, "x-vercel-cron-schedule");
  return userAgent.startsWith("vercel-cron/") && schedule === LEARN_CRON_SCHEDULE;
}

export { LEARN_CRON_SCHEDULE };
