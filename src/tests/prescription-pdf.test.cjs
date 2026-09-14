const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { buildPrescriptionPdf, generatePrescriptionPdf, PrescriptionLayoutError } = require("../lib/prescriptions/generatePrescription.ts");
const { preparePrescriptionShareFile } = require("../lib/renderPdfToPng.ts");
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "skinpro-pdf-test-"));
const originalDataDir = process.env.SKINPRO_DATA_DIR;
process.env.SKINPRO_DATA_DIR = temporary;
after(() => {
  if (originalDataDir === undefined) delete process.env.SKINPRO_DATA_DIR;
  else process.env.SKINPRO_DATA_DIR = originalDataDir;
  fs.rmSync(temporary, { recursive: true, force: true });
});
function draft(columnCount = 2, rows = 1) {
  const steps = { start_date: "09/14/2026" };
  for (let col = 1; col <= columnCount; col++) {
    steps[`Col${col}_Header`] = "[[highlight]]Morning[[/highlight]] routine";
    steps[`Col${col}_Header2`] = "[[highlight]]Every day[[/highlight]]";
    steps[`Col${col}`] = Array.from({ length: rows }, (_, row) => ({
      product: "First product line\n[[highlight]]Second product line[[/highlight]]\nTHIRDLINESENTINEL",
      directions: `Apply [[highlight]]gently[[/highlight]]. Step ${row + 1}.`
    }));
  }
  return steps;
}
async function readPdf(buffer) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const directory = path.dirname(require.resolve("pdfjs-dist/package.json"));
  const doc = await pdfjs.getDocument({ data: Uint8Array.from(buffer),
    standardFontDataUrl: path.join(directory, "standard_fonts/") }).promise;
  const pages = [];
  let highlightCount = 0;
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => item.str).join(" "));
    for (const item of content.items) {
      if (!item.str?.trim()) continue;
      assert.ok(item.transform[4] >= -0.1, `text starts off page: ${item.str}`);
      assert.ok(item.transform[4] + item.width <= page.view[2] + 0.5, `text ends off page: ${item.str}`);
      assert.ok(item.transform[5] >= 0, `text below page: ${item.str}`);
    }
    const operators = await page.getOperatorList();
    operators.fnArray.forEach((fn, index) => {
      if (fn !== pdfjs.OPS.setFillRGBColor) return;
      const value = operators.argsArray[index];
      if (value[0] > 250 && value[1] >= 240 && value[1] < 250 && value[2] >= 160 && value[2] < 180) highlightCount++;
    });
  }
  await doc.destroy();
  return { pages, highlightCount };
}
const compact = (text) => text.replace(/[\s-]+/g, "");
for (const columns of [2, 3, 4]) {
  test(`${columns} columns retain all product lines and all four highlighted field types`, async () => {
    const { buffer, pageCount } = await buildPrescriptionPdf({ clientName: "Synthetic Client", steps: draft(columns) });
    const { pages, highlightCount } = await readPdf(buffer);
    assert.equal(pages.length, pageCount);
    assert.equal(pages.length, 1);
    const text = compact(pages.join(" "));
    assert.equal(text.split("THIRDLINESENTINEL").length - 1, columns);
    assert.ok(text.includes("MORNING"));
    assert.ok(text.includes("EVERYDAY"));
    assert.ok(!text.includes("[["));
    assert.ok(highlightCount >= columns * 4, `Expected all highlighted field types, got ${highlightCount}`);
  });
}
test("wide headings wrap within their columns without losing text", async () => {
  const steps = draft(4);
  steps.Col4_Header = "[[highlight]]A deliberately wide heading across several lines[[/highlight]]";
  const result = await buildPrescriptionPdf({ clientName: "Synthetic Client", steps });
  const { pages } = await readPdf(result.buffer);
  assert.ok(compact(pages.join(" ")).includes("ADELIBERATELYWIDEHEADINGACROSSSEVERALLINES"));
});
test("oversized steps and unsupported glyphs return all field issues using 1-based positions", async () => {
  const steps = draft();
  steps.Col1[0].directions = "Very long directions\n".repeat(110);
  steps.Col2_Header2 = "Unsupported 🧴";
  steps.Col2[0].product = "Unknown 漢字";
  await assert.rejects(buildPrescriptionPdf({ clientName: "Synthetic Client", steps }), (error) => {
    assert.ok(error instanceof PrescriptionLayoutError);
    assert.ok(error.issues.some((issue) => issue.column === 1 && issue.row === 1 && issue.field === "directions"));
    assert.ok(error.issues.some((issue) => issue.column === 2 && issue.row === undefined && issue.field === "header2"));
    assert.ok(error.issues.some((issue) => issue.column === 2 && issue.row === 1 && issue.field === "product"));
    return true;
  });
});
test("multipage prescriptions retain every page and share the exact original PDF bytes", async () => {
  const steps = draft(2, 10);
  for (const column of [steps.Col1, steps.Col2]) {
    for (const row of column) row.directions = "Gentle daily care.\n".repeat(12);
    column[9].directions += "LASTSTEPVISIBLE";
  }
  const { buffer, pageCount } = await buildPrescriptionPdf({ clientName: "Synthetic Client", steps });
  const { pages } = await readPdf(buffer);
  assert.ok(pageCount > 1);
  assert.equal(pages.length, pageCount);
  assert.ok(compact(pages.at(-1)).includes("LASTSTEPVISIBLE"));
  const pdfPath = path.join(temporary, "multipage.pdf");
  fs.writeFileSync(pdfPath, buffer);
  const shared = await preparePrescriptionShareFile(pdfPath);
  assert.equal(shared.contentType, "application/pdf");
  assert.equal(shared.extension, "pdf");
  assert.deepEqual(shared.buffer, buffer);
});
test("single-page sharing remains a PNG", async () => {
  const { buffer } = await buildPrescriptionPdf({ clientName: "Synthetic Client", steps: draft() });
  const pdfPath = path.join(temporary, "singlepage.pdf");
  fs.writeFileSync(pdfPath, buffer);
  const shared = await preparePrescriptionShareFile(pdfPath);
  assert.equal(shared.contentType, "image/png");
  assert.equal(shared.extension, "png");
  assert.ok(shared.buffer.length > 100);
});
test("preflight and completed-file publish failure preserve previous PDF bytes and clean temp files", async () => {
  const outputPath = path.join(temporary, "existing.pdf");
  const oldBytes = Buffer.from("previous PDF bytes");
  fs.writeFileSync(outputPath, oldBytes);
  const invalid = draft();
  invalid.Col1[0].directions = "Long text\n".repeat(110);
  await assert.rejects(generatePrescriptionPdf({ clientId: 999999, clientName: "Synthetic Client", steps: invalid, outputPath }), PrescriptionLayoutError);
  assert.deepEqual(fs.readFileSync(outputPath), oldBytes);
  const rename = fs.promises.rename;
  fs.promises.rename = async () => { throw new Error("Synthetic publish failure"); };
  try {
    await assert.rejects(generatePrescriptionPdf({ clientId: 999999, clientName: "Synthetic Client", steps: draft(), outputPath }), /Synthetic publish failure/);
  } finally { fs.promises.rename = rename; }
  assert.deepEqual(fs.readFileSync(outputPath), oldBytes);
  assert.ok(!fs.readdirSync(temporary).some((filename) => filename.endsWith(".tmp")));
  await generatePrescriptionPdf({ clientId: 999999, clientName: "Synthetic Client", steps: draft(), outputPath });
  assert.equal(fs.readFileSync(outputPath).subarray(0, 5).toString(), "%PDF-");
});
