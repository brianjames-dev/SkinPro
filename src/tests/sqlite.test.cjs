const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { getDb } = require("../lib/db.ts");
const { withTransaction } = require("../lib/transaction.ts");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skinpro-sqlite-"));
const originalDataDir = process.env.SKINPRO_DATA_DIR;
let db;

before(() => {
  process.env.SKINPRO_DATA_DIR = dir;
  const seed = new DatabaseSync(path.join(dir, "skinpro.db"));
  seed.close();
  db = getDb();
});

after(() => {
  if (db?.isOpen) db.close();
  if (originalDataDir === undefined) delete process.env.SKINPRO_DATA_DIR;
  else process.env.SKINPRO_DATA_DIR = originalDataDir;
  fs.rmSync(dir, { recursive: true, force: true });
});

test("a failed commit rolls back and releases the connection for the next write", () => {
  db.exec(`CREATE TABLE parent (id INTEGER PRIMARY KEY);
    CREATE TABLE child (parent_id INTEGER REFERENCES parent(id) DEFERRABLE INITIALLY DEFERRED)`);
  assert.throws(() => withTransaction(db, "IMMEDIATE", () => {
    db.prepare("INSERT INTO child VALUES (?)").run(1);
  }), /FOREIGN KEY/);
  assert.equal(db.isTransaction, false);
  assert.equal(db.prepare("SELECT count(*) n FROM child").get().n, 0);
  withTransaction(db, "IMMEDIATE", () => db.exec("INSERT INTO parent VALUES (1)"));
});

test("upload and share tokens are each consumed exactly once", () => {
  const { issueUploadToken, consumeUploadToken } = require("../lib/qrTokens.ts");
  const { issueShareToken, consumeShareToken } = require("../lib/shareTokens.ts");
  const upload = issueUploadToken("photo", 7, 8);
  const share = issueShareToken(9);
  assert.equal(consumeUploadToken(upload.token).appointmentId, 8);
  assert.equal(consumeUploadToken(upload.token), null);
  assert.equal(consumeShareToken(share.token).prescriptionId, 9);
  assert.equal(consumeShareToken(share.token), null);
});

test("product fields bind by name and position, rejecting objects before an update", async () => {
  const { POST } = require("../app/api/products/route.ts");
  const { PATCH } = require("../app/api/products/[id]/route.ts");
  const request = (method, body) => new Request("http://localhost/api/products", {
    method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" }
  });
  const response = await POST(request("POST", { client_id: 7, date: "12/17/2026", product: "Example", size: null }));
  assert.equal(response.status, 201);
  const { product } = await response.json();
  const context = { params: { id: String(product.id) } };
  const invalid = await PATCH(request("PATCH", { product: {}, size: "invalid" }), context);
  assert.equal(invalid.status, 400);
  const update = await PATCH(request("PATCH", { cost: 12.5, brand: "Fixture" }), context);
  assert.equal(update.status, 200);
  const { product: saved } = await update.json();
  assert.equal(saved.product, "Example");
  assert.equal(saved.size, null);
  assert.equal(saved.cost, "12.5");
  assert.equal(saved.brand, "Fixture");
});
