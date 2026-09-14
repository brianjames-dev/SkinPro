const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Module = require("node:module");
const { PrescriptionLayoutError } = require("../lib/prescriptions/generatePrescription.ts");
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "skinpro-pdf-api-test-"));
after(() => fs.rmSync(temporary, { recursive: true, force: true }));
const issues = [{ column: 2, row: 3, field: "directions", message: "Split this step." }];
const steps = { start_date: "09/14/2026", Col1: [], Col2: [] };
const oldFile = path.join(temporary, "old.pdf");
const oldBytes = Buffer.from("Existing PDF stays intact");
fs.writeFileSync(oldFile, oldBytes);
let writes = 0;
const fakeDb = { prepare(sql) {
  return { get() {
    if (sql.includes("full_name")) return { full_name: "Synthetic Client" };
    if (sql.includes("COUNT(*)")) return { count: 0 };
    return { id: 5, client_id: 7, file_path: oldFile, data_json: JSON.stringify(steps) };
  }, run() { writes++; throw new Error("Unexpected write after rejected layout"); } };
}};
const load = Module._load;
Module._load = function(request, parent, ...rest) {
  if (request === "@/lib/db") return { getDb: () => fakeDb };
  if (request === "@/lib/skinproPaths") return { loadSkinproPaths: () => ({ dataDir: temporary, prescriptionsDir: temporary }) };
  if (request === "@/lib/api/ensureTables") return { ensureCurrentPrescriptionColumn() {} };
  if (request === "@/lib/prescriptions/generatePrescription") return {
    PrescriptionLayoutError, generatePrescriptionPdf: async () => { throw new PrescriptionLayoutError(issues); }
  };
  return load.call(this, request, parent, ...rest);
};
const createRoute = require("../app/api/prescriptions/route.ts");
const updateRoute = require("../app/api/prescriptions/[id]/route.ts");
const copyRoute = require("../app/api/prescriptions/[id]/copy/route.ts");
Module._load = load;
const body = { client_id: 7, target_client_id: 8, start_date: "09/14/2026", data: steps };
for (const [label, handler, method] of [
  ["create", createRoute.POST, "POST"], ["update", updateRoute.PATCH, "PATCH"], ["copy", copyRoute.POST, "POST"]
]) {
  test(`${label} returns actionable 422 issues without DB writes or replacing existing PDF`, async () => {
    const response = await handler(new Request("http://localhost/api/prescriptions/5", {
      method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    }), { params: { id: "5" } });
    assert.equal(response.status, 422);
    const data = await response.json();
    assert.deepEqual(data.issues, issues);
    assert.match(data.error, /Correct the listed fields/);
    assert.equal(writes, 0);
    assert.deepEqual(fs.readFileSync(oldFile), oldBytes);
  });
}
