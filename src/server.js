import "dotenv/config";
import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config, ROOT_DIR } from "./config.js";
import { store } from "./store.js";
import { securityHeaders } from "./middleware/security.js";
import { apiRouter } from "./routes/api.js";

const app = express();
app.set("trust proxy", 1);

app.use(securityHeaders);
app.use(express.json({ limit: "64kb" }));

app.use("/api", (req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, X-OpenAI-Key, X-OpenAI-Model, X-AI-Key, X-AI-Model, X-AI-Provider, Authorization"
  );
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  next();
});

app.use("/api", apiRouter);

// Serve the room page at "/". If the static files are not bundled with the
// serverless function (Vercel serves public/ from its CDN instead), fall back
// to the CDN copy at /index.html.
const INDEX_HTML = path.join(ROOT_DIR, "public", "index.html");
app.get("/", async (req, res, next) => {
  try {
    const html = await fs.readFile(INDEX_HTML, "utf8");
    res.type("html").send(html);
    return;
  } catch {
    // Static assets are served by Vercel's CDN, not bundled into the function.
  }
  try {
    const host = req.get("x-forwarded-host") || req.get("host");
    const proto = req.get("x-forwarded-proto") || "https";
    const upstream = await fetch(`${proto}://${host}/index.html`);
    if (!upstream.ok) throw new Error(`index fetch ${upstream.status}`);
    const html = await upstream.text();
    res.status(200).type("html").send(html);
  } catch (err) {
    next(err);
  }
});

app.use(
  express.static(path.join(ROOT_DIR, "public"), {
    extensions: ["html"]
  })
);

app.use((err, _req, res, _next) => {
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON request body." });
  }
  const status = Number(err?.status) || 500;
  if (status >= 500) {
    console.error("server_error", err?.message || "unknown");
  }
  const payload = {
    error: status >= 500 && !err.exchange
      ? "SHADOW encountered an internal error. Check server logs and try again."
      : err.message || "Request failed."
  };
  if (err?.code) payload.code = err.code;
  if (err?.availableUsdt != null) payload.availableUsdt = err.availableUsdt;
  if (err?.minNotional != null) payload.minNotional = err.minNotional;
  res.status(status).json(payload);
});

await store.init();

// On Vercel the platform invokes the exported Express app directly, so only
// bind a port when this file is started locally (e.g. `npm start`).
const isDirectRun =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (!process.env.VERCEL && isDirectRun) {
  const server = app.listen(config.port, () => {
    const mode = config.openaiApiKey ? `AI_CONNECTED (${config.openaiModel})` : "DEMO_MODE";
    console.log(`SHADOW v${config.version} Extreme running on http://localhost:${config.port} [${mode}]`);
  });

  function shutdown() {
    server.close(() => process.exit(0));
  }
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

export default app;
