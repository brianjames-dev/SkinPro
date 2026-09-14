const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "skinpro-share-test-"));
const filePath = path.join(temporary, "synthetic.pdf");
fs.writeFileSync(filePath, "%PDF-synthetic");
after(() => fs.rmSync(temporary, { recursive: true, force: true }));
let used = false;
let expiresAt = Infinity;
let renderError = false;
const payload = Buffer.from("%PDF-complete-all-pages");
const tokenInfo = () => used || expiresAt <= Date.now() ? null : { token: "test", prescriptionId: 7, expiresAt };
const load = Module._load;
Module._load = function(request, parent, ...rest) {
  if (request === "@/lib/db") return { getDb: () => ({ prepare: () => ({ get: () => ({ file_path: filePath }) }) }) };
  if (request === "@/lib/skinproPaths") return { loadSkinproPaths: () => ({ dataDir: temporary }) };
  if (request === "@/lib/shareTokens") return { getShareToken: tokenInfo, consumeShareToken: () => {
    const info = tokenInfo();
    if (info) used = true;
    return info;
  }};
  if (request === "@/lib/renderPdfToPng") return { preparePrescriptionShareFile: async () => {
    await new Promise((resolve) => setTimeout(resolve, 10));
    if (renderError) throw new Error("Synthetic render failure");
    return { buffer: payload, contentType: "application/pdf", extension: "pdf" };
  }};
  return load.call(this, request, parent, ...rest);
};
const { deliverPrescriptionShare } = require("../lib/prescriptions/deliverShare.ts");
Module._load = load;
const request = (headers) => new Request("http://localhost/api/prescriptions/share-image?token=test", { headers });
const reset = () => { used = false; expiresAt = Infinity; renderError = false; };

test("delivery sends one complete PDF response, proper filename/type and no partial ranges", async () => {
  reset();
  const response = await deliverPrescriptionShare(request({ Range: "bytes=0-5" }), "inline");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.equal(response.headers.get("content-length"), String(payload.length));
  assert.equal(response.headers.get("accept-ranges"), "none");
  assert.match(response.headers.get("content-disposition"), /prescription-7\.pdf/);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), payload);
  assert.equal((await deliverPrescriptionShare(request(), "inline")).status, 404);
});

test("simultaneous legacy and image URL deliveries have exactly one winner", async () => {
  reset();
  const responses = await Promise.all([
    deliverPrescriptionShare(request(), "inline"),
    deliverPrescriptionShare(request(), "attachment")
  ]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 404]);
});

test("failed preparation leaves token available; expiry is checked again after preparation", async () => {
  reset();
  renderError = true;
  assert.equal((await deliverPrescriptionShare(request(), "inline")).status, 500);
  assert.equal(used, false);
  renderError = false;
  expiresAt = Date.now() + 1;
  assert.equal((await deliverPrescriptionShare(request(), "inline")).status, 404);
  assert.equal(used, false);
  expiresAt = Infinity;
  assert.equal((await deliverPrescriptionShare(request(), "inline")).status, 200);
});

test("Strict Mode/concurrent mounts fetch once and reuse the fully received Blob", async () => {
  const { loadPrescriptionShareBlob } = require("../lib/prescriptions/loadShareBlob.ts");
  const originalFetch = global.fetch;
  let requests = 0;
  let resolveDownload;
  global.fetch = async () => {
    requests++;
    await new Promise((resolve) => { resolveDownload = resolve; });
    return new Response(payload, { headers: { "Content-Type": "application/pdf" } });
  };
  try {
    const first = loadPrescriptionShareBlob("strict-mode-test");
    const second = loadPrescriptionShareBlob("strict-mode-test");
    assert.equal(first, second);
    assert.equal(requests, 1);
    resolveDownload();
    const [a, b] = await Promise.all([first, second]);
    assert.equal(a, b);
    assert.equal(a.type, "application/pdf");
    assert.deepEqual(Buffer.from(await a.arrayBuffer()), payload);
    assert.equal(await loadPrescriptionShareBlob("strict-mode-test"), a);
    assert.equal(requests, 1);
  } finally { global.fetch = originalFetch; }
});
