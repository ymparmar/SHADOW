function header(headers, name) {
  if (!headers) return "";
  const direct = headers[name] ?? headers[name.toLowerCase()];
  return String(direct || "");
}

export function cronSecretConfigured(env = process.env) {
  return String(env.CRON_SECRET || "").trim().length > 0;
}

export function cronAuthorized(headers, env = process.env) {
  const secret = String(env.CRON_SECRET || "").trim();
  if (!secret) return false;
  return header(headers, "authorization") === `Bearer ${secret}`;
}
