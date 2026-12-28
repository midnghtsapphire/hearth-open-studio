// Hearth server: zero-dependency Node.js (>=18).
// Serves the web UI from ./public and proxies chat to Nebius Token Factory directly.
// The API key is read from the NEBIUS_API_KEY environment variable and never sent to the browser.

import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");

export const DEFAULT_BASE_URL = "https://api.tokenfactory.nebius.com/v1/";
export const DEFAULT_MODEL = "nvidia/Nemotron-3.5-Super-VL";

// Curated open models available on Nebius Token Factory. Any other model id can be typed in.
export const MODELS = [
  { id: "nvidia/Nemotron-3.5-Super-VL", label: "NVIDIA Nemotron 3.5 Super VL", vision: true, note: "Multimodal: text, images, video. 1M context. Open license (OpenMDW-1.1)." },
  { id: "deepseek-ai/DeepSeek-R1-0528", label: "DeepSeek R1 (0528)", vision: false, note: "Open reasoning model." },
];

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
};

const MAX_BODY = 25 * 1024 * 1024; // images are sent as data URLs

function config() {
  return {
    apiKey: process.env.NEBIUS_API_KEY || "",
    baseUrl: (process.env.NEBIUS_BASE_URL || DEFAULT_BASE_URL).replace(/\/?$/, "/"),
    defaultModel: process.env.HEARTH_MODEL || DEFAULT_MODEL,
  };
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error("Request too large"), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sanitizeMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) throw Object.assign(new Error("messages must be a non-empty array"), { status: 400 });
  if (messages.length > 200) throw Object.assign(new Error("Too many messages"), { status: 400 });
  return messages.map((m) => {
    const role = ["system", "user", "assistant"].includes(m?.role) ? m.role : "user";
    if (typeof m?.content === "string") return { role, content: m.content };
    if (Array.isArray(m?.content)) {
      const parts = m.content
        .filter((p) => p && (p.type === "text" || p.type === "image_url"))
        .map((p) => (p.type === "text" ? { type: "text", text: String(p.text ?? "") } : { type: "image_url", image_url: { url: String(p.image_url?.url ?? "") } }));
      return { role, content: parts };
    }
    return { role, content: "" };
  });
}

async function handleChat(req, res) {
  const { apiKey, baseUrl } = config();
  if (!apiKey) {
    return sendJson(res, 503, {
      error: "NEBIUS_API_KEY is not set on the server. Add a Nebius Token Factory API key and restart Hearth.",
      code: "no_key",
    });
  }
  let payload;
  try {
    payload = JSON.parse(await readBody(req));
  } catch (e) {
    return sendJson(res, e.status || 400, { error: e.status ? e.message : "Invalid JSON body" });
  }
  let messages;
  try {
    messages = sanitizeMessages(payload.messages);
  } catch (e) {
    return sendJson(res, e.status || 400, { error: e.message });
  }
  const model = typeof payload.model === "string" && payload.model.trim() ? payload.model.trim() : config().defaultModel;
  const temperature = Number.isFinite(payload.temperature) ? Math.min(2, Math.max(0, payload.temperature)) : 0.6;
  const maxTokens = Number.isFinite(payload.max_tokens) ? Math.min(16384, Math.max(1, Math.floor(payload.max_tokens))) : 2048;

  const upstreamBody = { model, messages, temperature, max_tokens: maxTokens, stream: true, stream_options: { include_usage: true } };

  const controller = new AbortController();
  req.on("close", () => controller.abort());

  let upstream;
  try {
    upstream = await fetch(baseUrl + "chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify(upstreamBody),
      signal: controller.signal,
    });
  } catch (e) {
    if (controller.signal.aborted) return;
    return sendJson(res, 502, { error: "Could not reach Nebius Token Factory: " + e.message });
  }

  if (!upstream.ok) {
    const text = await upstream.text().catch(() => "");
    return sendJson(res, upstream.status, { error: "Nebius Token Factory returned " + upstream.status, detail: text.slice(0, 2000), model });
  }

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-store",
    Connection: "keep-alive",
    "X-Hearth-Model": model,
    "X-Hearth-Provider": "nebius-token-factory",
  });
  try {
    for await (const chunk of upstream.body) res.write(chunk);
  } catch {
    // client or upstream closed
  }
  res.end();
}

async function handleModels(res) {
  const { apiKey, baseUrl, defaultModel } = config();
  let live = null;
  if (apiKey) {
    try {
      const r = await fetch(baseUrl + "models", { headers: { Authorization: "Bearer " + apiKey } });
      if (r.ok) {
        const d = await r.json();
        live = (d.data || []).map((m) => m.id).sort();
      }
    } catch {
      live = null;
    }
  }
  sendJson(res, 200, { defaultModel, curated: MODELS, live });
}

async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname);
  if (rel === "/" || rel === "") rel = "/index.html";
  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  try {
    const s = await stat(filePath);
    if (!s.isFile()) throw new Error("not a file");
    const data = await readFile(filePath);
    res.writeHead(200, { "Content-Type": MIME[path.extname(filePath)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  }
}

export function createServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://localhost");
    try {
      if (url.pathname === "/api/health" && req.method === "GET") {
        const { apiKey, baseUrl, defaultModel } = config();
        return sendJson(res, 200, { ok: true, keyConfigured: Boolean(apiKey), provider: "Nebius Token Factory", baseUrl, defaultModel });
      }
      if (url.pathname === "/api/models" && req.method === "GET") return await handleModels(res);
      if (url.pathname === "/api/chat" && req.method === "POST") return await handleChat(req, res);
      if (req.method === "GET" || req.method === "HEAD") return await serveStatic(req, res, url.pathname);
      sendJson(res, 405, { error: "Method not allowed" });
    } catch (e) {
      if (!res.headersSent) sendJson(res, 500, { error: "Server error: " + e.message });
      else res.end();
    }
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || "0.0.0.0";
  createServer().listen(port, host, () => {
    const { apiKey } = config();
    console.log("Hearth is running at http://localhost:" + port);
    console.log(apiKey ? "Nebius Token Factory key: configured" : "Nebius Token Factory key: NOT set (set NEBIUS_API_KEY to enable chat)");
  });
}
