const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { brotliDecompressSync, gunzipSync } = require("node:zlib");
const { createServer } = require("../server");

const build = fs.mkdtempSync(path.join(os.tmpdir(), "firu-static-"));
const script = "/static/js/main.1234abcd.js";
const style = "/static/css/53.abcdef12.chunk.css";
const js = Buffer.from("console.log('ready');\n".repeat(300));
const css = Buffer.from(".a {display: flex;}\n".repeat(300));
let server;

before(async () => {
  fs.mkdirSync(path.join(build, "static/js"), { recursive: true });
  fs.mkdirSync(path.join(build, "static/css"));
  fs.writeFileSync(path.join(build, script), js);
  fs.writeFileSync(path.join(build, style), css);
  fs.writeFileSync(path.join(build, script + ".map"), "{}");
  fs.writeFileSync(path.join(build, "index.html"), "<div>FiruApp</div>");
  fs.utimesSync(path.join(build, "index.html"), 100, 100);
  fs.writeFileSync(path.join(build, "logo.svg"), "<svg/>");
  server = createServer(build);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
});

after(async () => {
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(build, { recursive: true, force: true });
});

// Keep the raw response so encoding, length and validators can be checked independently.
const request = (url, headers = {}, method = "GET") => new Promise((resolve, reject) => {
  const options = { agent: false, host: "127.0.0.1", port: server.address().port, path: url, headers, method };
  http.request(options, response => {
    const chunks = [];
    response.on("data", data => chunks.push(data));
    response.on("error", reject);
    response.on("end", () => resolve({
      status: response.statusCode,
      headers: response.headers,
      body: Buffer.concat(chunks),
    }));
  }).on("error", reject).end();
});

test("concurrent requests for hashed assets negotiate independent representations", async () => {
  const responses = await Promise.all([
    [script, "gzip, deflate, br", "br", js],
    [script, "GZIP; q=0.8, br;q=0.3", "gzip", js],
    [script, "br;q=0,gzip;q=0", undefined, js],
    [script, "identity;q=1, gzip;q=0.8", undefined, js],
    [script, "identity;q=1, *;q=0", undefined, js],
    [style + "?v=1", "br;q=0, *;q=1", "gzip", css],
    [style, "br", "br", css],
  ].map(async ([url, accept, encoding, expected]) => {
    const { status, body, headers } = await request(url, { "Accept-Encoding": accept });
    assert.equal(status, 200);
    assert.equal(headers["cache-control"], "public, max-age=31536000, immutable");
    assert.equal(headers.vary, "Accept-Encoding");
    assert.equal(headers["content-encoding"], encoding);
    assert.equal(Number(headers["content-length"]), body.length);
    if (encoding) assert.ok(body.length < expected.length);
    assert.deepEqual(encoding === "br" ? brotliDecompressSync(body) : encoding ? gunzipSync(body) : body, expected);
    return headers.etag;
  }));
  assert.equal(new Set(responses.slice(0, 3)).size, 3);
  assert.equal((await request(script, { "Accept-Encoding": "*;q=0" })).status, 406);
});

test("HEAD and conditional GET keep the negotiated cache key", async () => {
  const headers = { "Accept-Encoding": "br" };
  const get = await request(script, headers);
  const head = await request(script, headers, "HEAD");
  assert.equal(head.body.length, 0);
  for (const key of ["content-length", "content-encoding", "etag", "vary"]) {
    assert.equal(head.headers[key], get.headers[key]);
  }
  const validator = { "If-None-Match": '"other", ' + get.headers.etag };
  const response = await request(script, { ...headers, ...validator });
  assert.equal(response.status, 304);
  assert.equal(response.body.length, 0);
  assert.equal(response.headers.vary, "Accept-Encoding");
  assert.deepEqual((await request(script, validator)).body, js);
});

test("SPA routes revalidate the document and unversioned assets do not become immutable", async () => {
  const root = await request("/");
  assert.equal(root.headers["cache-control"], "no-cache");
  assert.ok(root.headers.etag);
  assert.match(root.headers["content-type"], /^text\/html/);
  assert.deepEqual((await request("/owner-dashboard?view=route")).body, root.body);
  assert.equal((await request("/pets", { "If-None-Match": root.headers.etag })).status, 304);
  for (const url of ["/logo.svg", script + ".map"]) {
    const file = await request(url, { "Accept-Encoding": "br" });
    assert.equal(file.headers["cache-control"], "no-cache");
    assert.equal(file.headers["content-encoding"], undefined);
  }
});

test("missing chunks do not fall back to HTML and bad paths do not crash the server", async () => {
  assert.equal((await request("/pets", {}, "POST")).status, 405);
  const missing = await request("/static/js/old.12345678.chunk.js");
  assert.equal(missing.status, 404);
  assert.equal(missing.headers["cache-control"], "no-store");
  for (const url of ["/%ZZ", "/%00", "/%2e%2e/file", "/bad%5cpath"]) {
    assert.equal((await request(url)).status, 400);
  }
  assert.equal((await request("/pets")).status, 200);
});

test("a changed file cannot reuse an old compressed body or validator", async () => {
  const headers = { "Accept-Encoding": "br" };
  const previous = await request(script, headers);
  fs.writeFileSync(path.join(build, script), "updated");
  const updated = await request(script, { ...headers, "If-None-Match": previous.headers.etag });
  assert.equal(updated.status, 200);
  assert.notEqual(updated.headers.etag, previous.headers.etag);
  assert.equal(updated.headers["content-encoding"], undefined);
  assert.equal(updated.body.toString(), "updated");
});

test("a new deployment revalidates HTML even if size and mtime match", async () => {
  const previous = await request("/pets");
  await new Promise(resolve => server.close(resolve));
  fs.writeFileSync(path.join(build, "index.html"), "<div>FiruNew</div>");
  fs.utimesSync(path.join(build, "index.html"), 100, 100);
  server = createServer(build);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const updated = await request("/pets", { "If-None-Match": previous.headers.etag });
  assert.equal(updated.status, 200);
  assert.notEqual(updated.headers.etag, previous.headers.etag);
  assert.equal(updated.body.toString(), "<div>FiruNew</div>");
});
