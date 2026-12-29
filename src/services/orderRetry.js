export function isTransientOrderError(error) {
  const text = String(error?.message || error || "");
  return /software caused connection abort|econnreset|etimedout|socket hang up|network|fetch failed|aborted/i.test(text);
}

export function makeClientOrderId(prefix = "shadow") {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`.slice(0, 36);
}

export async function placeIdempotentOrder({
  clientOrderId,
  submit,
  lookup
}) {
  const id = clientOrderId || makeClientOrderId();
  try {
    return { ...(await submit(id)), clientOrderId: id, retried: false };
  } catch (err) {
    if (!isTransientOrderError(err)) throw err;
    const existing = await lookup(id);
    if (existing) return { ...existing, clientOrderId: id, retried: true, recovered: true };
    return { ...(await submit(id)), clientOrderId: id, retried: true, recovered: false };
  }
}
