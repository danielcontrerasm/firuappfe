const http = require("node:http");
const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { pipeline } = require("node:stream/promises");
const { brotliCompressSync, constants, gzipSync } = require("node:zlib");

const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webp": "image/webp",
};

// CRA output names include the content hash before the extension or ".chunk".
const versioned = /^\/static\/.+\.[a-f0-9]{8,}(?:\.chunk)?\.[a-z0-9]+$/i;
const revision = (stat) => `${stat.size}-${stat.mtimeMs}-${stat.ctimeMs}`;

// Prepare the build once, before accepting connections. Other files and
// anything over budget still stream from disk without per-request compression.
function prepareAssets(buildDir) {
  const assets = new Map();
  let remaining = 8 * 1024 * 1024;
  for (const folder of ["js", "css"]) {
    const dir = path.join(buildDir, "static", folder);
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const url = `/static/${folder}/${entry.name}`;
      if (!entry.isFile() || !versioned.test(url) || !url.endsWith("." + folder)) continue;
      const file = path.join(dir, entry.name);
      const stat = fs.statSync(file);
      if (stat.size > 4 * 1024 * 1024 || !remaining) continue;
      const data = fs.readFileSync(file);
      const br = brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } });
      const gzip = gzipSync(data);
      if (br.length + gzip.length > remaining) continue;
      assets.set(file, { revision: revision(stat), br, gzip });
      remaining -= br.length + gzip.length;
    }
  }
  return assets;
}

function negotiate(header = "", compressed) {
  if (!header) return "identity";
  const quality = new Map();
  for (const token of header.toLowerCase().split(",")) {
    const [name, weight = "1"] = token.trim().split(/\s*;\s*q\s*=\s*/);
    const q = Number(weight);
    quality.set(name, q >= 0 && q <= 1 ? q : 0);
  }
  const wildcard = quality.get("*");
  // Identity remains available unless explicitly rejected. Prefer any
  // supported advertised encoding unless the client ranks identity higher.
  const identity = quality.get("identity");
  let encoding = (identity ?? wildcard) === 0 ? null : "identity";
  let best = identity ?? 0;
  if (compressed) {
    for (const coding of ["gzip", "br"]) {
      const q = quality.get(coding) ?? wildcard ?? 0;
      if (q > 0 && q >= best) {
        best = q;
        encoding = coding;
      }
    }
  }
  return encoding;
}

function fail(response, status) {
  response.writeHead(status, { "Cache-Control": "no-store", "Content-Type": "text/plain" });
  response.end(http.STATUS_CODES[status]);
}

function createServer(buildDir) {
  const assets = prepareAssets(buildDir);
  const index = path.join(buildDir, "index.html");
  // Reproducible builds can preserve the timestamp and size but change the
  // chunk URLs. Validate the SPA entry point against its actual contents.
  const indexStat = fs.statSync(index, { throwIfNoEntry: false });
  const indexTag = indexStat
    ? createHash("sha256").update(fs.readFileSync(index)).digest("hex")
    : null;
  return http.createServer(async (request, response) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      response.setHeader("Allow", "GET, HEAD");
      return fail(response, 405);
    }
    let url;
    try {
      url = decodeURIComponent(request.url.split("?")[0]);
    } catch {
      return fail(response, 400);
    }
    if (!url.startsWith("/") || /[\\\0]/.test(url) || url.split("/").includes("..")) {
      return fail(response, 400);
    }
    url = url === "/" ? "/index.html" : path.posix.normalize(url);
    let file = path.join(buildDir, url);
    try {
      let stat = await fs.promises.stat(file).catch(error => {
        if (error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
      });
      if (!stat?.isFile()) {
        // A stale chunk URL must not receive the SPA document.
        if (url.startsWith("/static/")) return fail(response, 404);
        file = index;
        stat = await fs.promises.stat(file);
      }
      const asset = assets.get(file);
      const compressed = asset?.revision === revision(stat);
      if (compressed) response.setHeader("Vary", "Accept-Encoding");
      const encoding = negotiate(request.headers["accept-encoding"], compressed);
      if (!encoding) return fail(response, 406);

      const isCurrentIndex = file === index && indexTag && revision(indexStat) === revision(stat);
      const version = isCurrentIndex ? indexTag : revision(stat);
      const tag = `"${version}-${encoding}"`;
      response.setHeader("ETag", "W/" + tag);
      response.setHeader("Cache-Control", versioned.test(url)
        ? "public, max-age=31536000, immutable" : "no-cache");
      const validators = request.headers["if-none-match"]?.split(",");
      if (validators?.some(v => v.trim() === "*" || v.trim().replace(/^W\//, "") === tag)) {
        response.writeHead(304);
        return response.end();
      }
      const body = encoding === "identity" ? null : asset[encoding];
      if (body) response.setHeader("Content-Encoding", encoding);
      response.setHeader("Content-Type", contentTypes[path.extname(file).toLowerCase()] || "application/octet-stream");
      response.setHeader("Content-Length", body?.length ?? stat.size);
      if (request.method === "HEAD") return response.end();
      if (body) return response.end(body);
      await pipeline(fs.createReadStream(file), response);
    } catch (error) {
      if (!response.destroyed) fail(response, error.code === "ENOENT" ? 503 : 500);
    }
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  createServer(path.resolve(__dirname, process.env.BUILD_PATH || "build")).listen(port, () => {
    console.log(`Pet Tracker server listening on port ${port}`);
  });
}

module.exports = { createServer };
