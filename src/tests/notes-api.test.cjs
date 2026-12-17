const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

test("first API access automatically migrates its configured database; note routes preserve their contracts", async (t) => {
  // This process exclusively points getDb at synthetic fixture data; no .env or user pointers are read.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skinpro-notes-api-"));
  const dbPath = path.join(dir, "SkinPro #1 100%.db");
  const originalDataDir = process.env.SKINPRO_DATA_DIR;
  process.env.SKINPRO_DATA_DIR = dir;
  let db;
  t.after(() => {
    if (db?.isOpen) db.close();
    if (originalDataDir === undefined) delete process.env.SKINPRO_DATA_DIR; else process.env.SKINPRO_DATA_DIR = originalDataDir;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  fs.writeFileSync(path.join(dir, "paths.json"), JSON.stringify({ database: dbPath, photos: path.join(dir, "photos"), profile_pictures: path.join(dir, "profiles") }));
  const { getDb } = require("../lib/db.ts");
  assert.throws(() => getDb(), /unable to open database file/);
  assert.equal(fs.existsSync(dbPath), false);
  assert.equal(fs.existsSync(path.join(dir, "backups")), false);
  const seed = new DatabaseSync(dbPath);
  seed.exec(`CREATE TABLE clients (id INTEGER PRIMARY KEY, full_name TEXT, primary_phone TEXT, email TEXT);
    INSERT INTO clients VALUES(1,'Fixture Client',NULL,NULL);
    CREATE TABLE alerts (id INTEGER PRIMARY KEY,client_id INTEGER,deadline TEXT,notes TEXT);
    INSERT INTO alerts VALUES(7,1,'10/01/2026','original reminder');`);
  assert.equal(seed.prepare("SELECT 1 FROM sqlite_master WHERE name='quick_notes'").get(), undefined);
  seed.close();
  const quickRoutes = require("../app/api/quick-notes/route.ts");
  const quickItem = require("../app/api/quick-notes/[id]/route.ts");
  const notesRoutes = require("../app/api/notes/route.ts");
  const noteItem = require("../app/api/notes/[id]/route.ts");
  const request = (url, method = "GET", body) => new Request(`http://localhost:3000${url}`, {
    method, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { "Content-Type": "application/json" } })
  });

  const initial = await quickRoutes.GET(request("/api/quick-notes"));
  assert.equal(initial.status, 200);
  db = getDb();
  assert.equal(db.prepare("PRAGMA journal_mode").get().journal_mode, "wal");
  assert.equal(db.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);
  assert.equal(db.prepare("PRAGMA busy_timeout").get().timeout, 10_000);
  const first = await initial.json();
  assert.equal(first.quickNotes.length, 1);
  assert.equal(first.quickNotes[0].source_id, 7);
  assert.equal(first.quickNotes[0].created_at, null);
  assert.equal(fs.readdirSync(path.join(dir, "backups")).length, 1);
  assert.equal(getDb().prepare("SELECT count(*) n FROM skinpro_migrations").get().n, 1);

  const createdResponse = await quickRoutes.POST(request("/api/quick-notes", "POST", { client_id: 1, notes: "quick without dates", phone: "do not store" }));
  assert.equal(createdResponse.status, 201);
  const { quickNote } = await createdResponse.json();
  assert.equal(quickNote.primary_phone, null);
  assert.equal(quickNote.initial_date, null);
  assert.equal(quickNote.follow_up_date, null);
  assert.ok(quickNote.created_at);
  const context = { params: { id: String(quickNote.id) } };
  assert.equal((await quickItem.PATCH(request("/api/quick-notes/x", "PATCH", { done: true }), context)).status, 200);
  assert.equal((await (await quickRoutes.GET(request("/api/quick-notes"))).json()).quickNotes.length, 1);
  assert.equal((await (await quickRoutes.GET(request("/api/quick-notes?client_id=1&include_done=1"))).json()).quickNotes.length, 2);
  assert.equal((await quickItem.PATCH(request("/api/quick-notes/x", "PATCH", { done_at: "09/01/2026" }), context)).status, 200);
  const repeated = await quickItem.PATCH(request("/api/quick-notes/x", "PATCH", { done: true }), context);
  assert.equal((await repeated.json()).quickNote.done_at, "09/01/2026");
  assert.equal((await quickItem.PATCH(request("/api/quick-notes/x", "PATCH", { done: false }), context)).status, 200);
  assert.equal((await (await quickRoutes.GET(request("/api/quick-notes"))).json()).quickNotes.length, 2);

  const noteResponse = await notesRoutes.POST(request("/api/notes", "POST", { client_id: 1, date_seen: "09/01/2026", notes: "ordinary", follow_up_date: "11/01/2026" }));
  assert.equal(noteResponse.status, 201);
  const { note } = await noteResponse.json();
  assert.equal(note.follow_up_date, "11/01/2026");
  const corrected = await noteItem.PATCH(request("/api/notes/x", "PATCH", { done_at: "09/02/2026", follow_up_date: null }), { params: { id: String(note.id) } });
  const correctedNote = (await corrected.json()).note;
  assert.equal(correctedNote.created_at, note.created_at);
  assert.equal(correctedNote.follow_up_date, null);
  assert.equal((await (await notesRoutes.GET(request("/api/notes?client_id=1"))).json()).notes[0].done_at, "09/02/2026");
  assert.equal(getDb().prepare("SELECT count(*) n FROM quick_notes").get().n, 2);

  for (const url of ["/api/quick-notes?client_id=0", "/api/quick-notes?client_id=1.5", "/api/quick-notes?include_done=true"]) {
    assert.equal((await quickRoutes.GET(request(url))).status, 400);
  }
  assert.equal((await quickRoutes.POST(request("/api/quick-notes", "POST", []))).status, 400);
  assert.equal((await quickRoutes.POST(new Request("http://localhost/api/quick-notes", { method: "POST", body: "{" }))).status, 400);
  assert.equal((await quickRoutes.POST(request("/api/quick-notes", "POST", { client_id: 1, follow_up_date: "02/30/2026" }))).status, 400);
  assert.equal((await quickItem.PATCH(request("/api/quick-notes/x", "PATCH", { done_at: "bad" }), context)).status, 400);
  assert.equal((await quickItem.GET(request("/api/quick-notes/999"), { params: { id: "999" } })).status, 404);
  assert.equal((await notesRoutes.GET(request("/api/notes"))).status, 400);
  assert.equal((await noteItem.PATCH(request("/api/notes/x", "PATCH", { date_seen: "02/30/2026" }), { params: { id: String(note.id) } })).status, 400);
  for (const endpoint of ["alerts", "maintenance"]) {
    const old = require(`../app/api/${endpoint}/route.ts`);
    const oldItem = require(`../app/api/${endpoint}/[id]/route.ts`);
    for (const action of [old.GET, old.POST, oldItem.PATCH, oldItem.DELETE]) assert.equal(action().status, 410);
  }
  assert.equal((await quickItem.DELETE(request("/api/quick-notes/x", "DELETE"), context)).status, 200);
  assert.equal((await quickItem.DELETE(request("/api/quick-notes/x", "DELETE"), context)).status, 404);
  assert.equal((await noteItem.DELETE(request("/api/notes/x", "DELETE"), { params: { id: String(note.id) } })).status, 200);
  assert.equal(fs.readdirSync(path.join(dir, "backups")).length, 1);
});
