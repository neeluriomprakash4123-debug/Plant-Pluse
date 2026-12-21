import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

import {
  DISEASE_DATABASE,
  PROJECT_METADATA,
  SAMPLE_LEAVES
} from "../public/js/agrovision-core.js";
import { analyzeLeafServer } from "./ai-service.js";
import { addScan, clearScans, confirmScan, listScans } from "./store.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT_DIR, "public");
const UPLOADS_DIR = path.join(ROOT_DIR, "uploads");

loadEnvFile(path.join(ROOT_DIR, ".env"));

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon"
};

function loadEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx === -1) continue;
    const key = trimmed.slice(0, idx).trim();
    const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
    if (key && !(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("Payload too large (max 8 MB)"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON request body"));
      }
    });
    req.on("error", reject);
  });
}

function serveStatic(reqPath, res) {
  const cleanPath = reqPath === "/" ? "/index.html" : reqPath;
  const resolved = path.resolve(PUBLIC_DIR, `.${cleanPath}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  let target = resolved;
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    target = path.join(PUBLIC_DIR, "index.html");
  }

  const ext = path.extname(target).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": contentType });
  fs.createReadStream(target).pipe(res);
}

function saveUploadedImage(imageBase64, mimeType, fileName) {
  if (!imageBase64) return null;
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  const cleanBase64 = imageBase64.replace(/^data:[^;]+;base64,/, "");
  const buffer = Buffer.from(cleanBase64, "base64");
  const ext = mimeType?.includes("png") ? ".png" : mimeType?.includes("webp") ? ".webp" : ".jpg";
  const safeName = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`;
  fs.writeFileSync(path.join(UPLOADS_DIR, safeName), buffer);
  return { buffer, storedFileName: safeName, originalName: fileName || safeName };
}

export function createAppServer() {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = url.pathname;

    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
      });
      res.end();
      return;
    }

    try {
      if (pathname === "/api/health" && req.method === "GET") {
        return sendJson(res, 200, {
          ok: true,
          service: "PlantPulse: AgroVision Full-Stack Server",
          mode: "fullstack",
          cloudAiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
          timestamp: new Date().toISOString()
        });
      }

      if (pathname === "/api/metadata" && req.method === "GET") {
        return sendJson(res, 200, { ok: true, metadata: PROJECT_METADATA });
      }

      if (pathname === "/api/diseases" && req.method === "GET") {
        const query = (url.searchParams.get("q") || "").trim().toLowerCase();
        const diseases = query
          ? DISEASE_DATABASE.filter((d) =>
              JSON.stringify(d).toLowerCase().includes(query)
            )
          : DISEASE_DATABASE;
        return sendJson(res, 200, {
          ok: true,
          count: diseases.length,
          diseases,
          samples: SAMPLE_LEAVES
        });
      }

      if (pathname === "/api/scans" && req.method === "GET") {
        return sendJson(res, 200, { ok: true, scans: listScans() });
      }

      if (pathname === "/api/scans" && req.method === "DELETE") {
        clearScans();
        return sendJson(res, 200, { ok: true, scans: [] });
      }

      const confirmMatch = pathname.match(/^\/api\/scans\/([^/]+)\/confirm$/);
      if (confirmMatch && req.method === "PATCH") {
        const updated = confirmScan(decodeURIComponent(confirmMatch[1]));
        if (!updated) {
          return sendJson(res, 404, { ok: false, error: "Scan record not found" });
        }
        return sendJson(res, 200, { ok: true, scan: updated });
      }

      if (pathname === "/api/analyze" && req.method === "POST") {
        const body = await readJsonBody(req);
        const savedImage = saveUploadedImage(body.imageBase64, body.mimeType, body.fileName);

        const report = await analyzeLeafServer({
          imageBuffer: savedImage?.buffer || null,
          mimeType: body.mimeType || "image/jpeg",
          features: body.features || null,
          cropHint: body.cropHint || "auto",
          fileName: body.fileName || "",
          sampleId: body.sampleId || null,
          simulateOutage: Boolean(body.simulateOutage)
        });

        const scanRecord = addScan({
          id: `scan-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`,
          timestamp: new Date().toISOString(),
          region: body.region || "Field Upload",
          fileName: body.fileName || (body.sampleId ? `${body.sampleId}.svg` : "leaf_capture.jpg"),
          diseaseId: report.diseaseId,
          crop: report.crop,
          disease: report.disease,
          confidence: report.confidence,
          severity: report.severity,
          engine: report.engine,
          fallbackUsed: report.fallbackUsed,
          latencyMs: report.latencyMs,
          agronomistConfirmed: false
        });

        return sendJson(res, 200, {
          ok: true,
          report,
          scanRecord
        });
      }

      if (pathname.startsWith("/api/")) {
        return sendJson(res, 404, { ok: false, error: "API route not found" });
      }

      return serveStatic(pathname, res);
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message || "Internal server error" });
    }
  });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  const PORT = Number(process.env.PORT || 3000);
  const HOST = process.env.HOST || "0.0.0.0";
  const server = createAppServer();
  server.listen(PORT, HOST, () => {
    console.log(`PlantPulse: AgroVision running at http://localhost:${PORT}`);
  });
}
