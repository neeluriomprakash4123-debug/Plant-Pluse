import test from "node:test";
import assert from "node:assert/strict";
import { createAppServer } from "../server/index.js";

let server;
let baseUrl;

test.before(async () => {
  server = createAppServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test("GET /api/health returns fullstack status", async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.mode, "fullstack");
});

test("GET /api/diseases returns multilingual catalog and samples", async () => {
  const res = await fetch(`${baseUrl}/api/diseases?q=rice`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.ok(data.count >= 2);
  assert.ok(Array.isArray(data.samples));
});

test("POST /api/analyze runs fallback diagnosis and persists scan", async () => {
  const res = await fetch(`${baseUrl}/api/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sampleId: "sample-tomato-early-blight",
      cropHint: "tomato",
      simulateOutage: true
    })
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.report.diseaseId, "tomato-early-blight");
  assert.equal(data.report.fallbackUsed, true);
  assert.ok(data.report.causes.te.length > 10);
  assert.ok(data.report.causes.hi.length > 10);
  assert.ok(data.scanRecord.id);

  // Toggle agronomist confirmation
  const patchRes = await fetch(`${baseUrl}/api/scans/${data.scanRecord.id}/confirm`, {
    method: "PATCH"
  });
  assert.equal(patchRes.status, 200);
  const patchData = await patchRes.json();
  assert.equal(patchData.scan.agronomistConfirmed, true);
});
