const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || "127.0.0.1";
const PUBLIC_DIR = path.join(__dirname, "public");
const DEFAULT_BLYNK_SERVER = process.env.BLYNK_SERVER || "blynk.cloud";
const ENV_TOKEN = process.env.BLYNK_AUTH_TOKEN || "";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(payload);
}

function normalizeBlynkServer(input) {
  const raw = String(input || DEFAULT_BLYNK_SERVER).trim();
  const withoutProtocol = raw.replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
  const host = withoutProtocol.toLowerCase();

  if (!/^[a-z0-9.-]+$/.test(host)) {
    throw new Error("Blynk server address contains invalid characters.");
  }

  if (host !== "blynk.cloud" && !host.endsWith(".blynk.cloud")) {
    throw new Error("Only blynk.cloud server addresses are allowed.");
  }

  return host;
}

async function fetchText(url) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        accept: "application/json,text/plain,*/*"
      }
    });
    const text = await response.text();

    if (!response.ok) {
      let message = text;
      try {
        const parsed = JSON.parse(text);
        message = parsed.error && parsed.error.message ? parsed.error.message : text;
      } catch (_) {
        // Keep the original response text.
      }
      throw new Error(message || `Blynk request failed with HTTP ${response.status}.`);
    }

    return text;
  } finally {
    clearTimeout(timeout);
  }
}

function readPin(values, pin) {
  if (!values || typeof values !== "object") return undefined;
  const upper = pin.toUpperCase();
  const lower = pin.toLowerCase();
  return values[upper] !== undefined ? values[upper] : values[lower];
}

async function getBlynkSummary(query, requestToken) {
  const token = String(requestToken || query.get("token") || ENV_TOKEN).trim();
  const server = normalizeBlynkServer(query.get("server"));

  if (!token) {
    const error = new Error("Missing Blynk auth token.");
    error.statusCode = 400;
    throw error;
  }

  const base = `https://${server}/external/api`;
  const tokenParam = encodeURIComponent(token);

  const [valuesText, onlineText] = await Promise.all([
    fetchText(`${base}/getAll?token=${tokenParam}`),
    fetchText(`${base}/isHardwareConnected?token=${tokenParam}`).catch(() => "false")
  ]);

  let values = {};
  try {
    values = JSON.parse(valuesText);
  } catch (_) {
    values = {};
  }

  const normalized = {
    v0: readPin(values, "V0"),
    v1: readPin(values, "V1"),
    v2: readPin(values, "V2"),
    v3: readPin(values, "V3"),
    v4: readPin(values, "V4"),
    v5: readPin(values, "V5"),
    v6: readPin(values, "V6")
  };

  return {
    fetchedAt: new Date().toISOString(),
    server,
    online: String(onlineText).trim().toLowerCase() === "true",
    pins: normalized,
    raw: values
  };
}

function serveStatic(req, res, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, requested));

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    const ext = path.extname(filePath);
    res.writeHead(200, {
      "content-type": MIME_TYPES[ext] || "application/octet-stream",
      "cache-control": "no-cache"
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname === "/api/config") {
    sendJson(res, 200, {
      defaultServer: DEFAULT_BLYNK_SERVER,
      hasServerToken: Boolean(ENV_TOKEN)
    });
    return;
  }

  if (url.pathname === "/api/blynk") {
    try {
      const requestToken = req.headers["x-blynk-token"];
      const summary = await getBlynkSummary(url.searchParams, requestToken);
      sendJson(res, 200, summary);
    } catch (error) {
      sendJson(res, error.statusCode || 502, {
        error: error.message || "Unable to read Blynk data."
      });
    }
    return;
  }

  serveStatic(req, res, url.pathname);
});

server.listen(PORT, HOST, () => {
  console.log(`Firework Monitor dashboard: http://${HOST}:${PORT}`);
});
