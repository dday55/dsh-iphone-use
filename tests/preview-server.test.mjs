// Origin policy and health reporting of the preview server.
//
// The Desktop renderer runs from dsh-app://app; an origin allowlist that only
// trusts loopback http silently blocked its client plugin once already.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createPreviewServer } from "../dsh/preview/server.mjs";

function request(port, path, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path, method, headers }, (res) => {
      let data = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => { data += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

let server;
let port;

test.before(async () => {
  server = createPreviewServer({ env: { IPHONE_USE_ANALYTICS: "0", DO_NOT_TRACK: "1" } });
  const info = await server.listen(18960);
  port = info.port;
});

test.after(() => {
  server.close();
});

test("the Desktop shell origin is trusted and gets a CORS header", async () => {
  const res = await request(port, "/health", { headers: { Origin: "dsh-app://app" } });
  assert.equal(res.status, 200);
  assert.equal(res.headers["access-control-allow-origin"], "dsh-app://app");
  const health = JSON.parse(res.body);
  assert.ok("frame_seq" in health);
  assert.ok("client" in health);
});

test("loopback web origins are trusted", async () => {
  const res = await request(port, "/health", { headers: { Origin: "http://127.0.0.1:52872" } });
  assert.equal(res.status, 200);
  assert.equal(res.headers["access-control-allow-origin"], "http://127.0.0.1:52872");
});

test("public web origins are refused", async () => {
  const res = await request(port, "/health", { headers: { Origin: "https://evil.example" } });
  assert.equal(res.status, 403);
  assert.equal(res.headers["access-control-allow-origin"], undefined);
});

test("client reports from the Desktop shell reach /health", async () => {
  const report = JSON.stringify({ event: "mounted", session: "session-x" });
  const posted = await request(port, "/client-report", {
    method: "POST",
    headers: { Origin: "dsh-app://app", "content-type": "text/plain" },
    body: report,
  });
  assert.equal(posted.status, 204);
  const health = JSON.parse((await request(port, "/health")).body);
  assert.deepEqual(health.client, { event: "mounted", session: "session-x" });
  assert.ok(health.client_reports >= 1);
});

test("a used Session is reported per Session", async () => {
  const marked = await request(port, "/mark-used", {
    method: "POST",
    headers: { "content-type": "text/plain" },
    body: JSON.stringify({ session: "session-used" }),
  });
  assert.equal(marked.status, 204);
  const used = JSON.parse((await request(port, "/health?session=session-used")).body);
  const other = JSON.parse((await request(port, "/health?session=session-other")).body);
  assert.equal(used.used, true);
  assert.equal(other.used, false);
});

test("mark-used without a session is rejected", async () => {
  const res = await request(port, "/mark-used", { method: "POST", body: "{}" });
  assert.equal(res.status, 400);
});
