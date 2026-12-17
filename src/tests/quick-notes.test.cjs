const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");
const { runMigrations, QUICK_NOTES_MIGRATION } = require("../lib/migrations.ts");
const { withTransaction } = require("../lib/transaction.ts");
const quick = require("../lib/quickNotes.ts");
const ordinary = require("../lib/clientNotes.ts");
const { deleteClientNotesAndReminders } = require("../lib/clientNoteCleanup.ts");
const { isCalendarDate, calendarDateKey, todayCalendarDate } = require("../lib/calendarDates.ts");

function fixture(t, { legacy = false, empty = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "skinpro-notes-test-"));
  const dbPath = path.join(dir, "skinpro.db");
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(`CREATE TABLE clients (id INTEGER PRIMARY KEY, full_name TEXT, primary_phone TEXT, email TEXT);
    INSERT INTO clients VALUES (1, 'Fixture One', '555-0101', 'one@example.invalid'), (2, 'Fixture Two', NULL, NULL);`);
  if (!empty) {
    db.exec(`CREATE TABLE alerts (id INTEGER PRIMARY KEY, client_id INTEGER, deadline TEXT NOT NULL, notes TEXT);
      CREATE TABLE maintenance (id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, last_talked_date TEXT NOT NULL,
        notes TEXT${legacy ? "" : ", follow_up_date TEXT"}, FOREIGN KEY(client_id) REFERENCES clients(id) ON DELETE CASCADE);
      CREATE TABLE client_notes (id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL, date_seen TEXT NOT NULL,
        notes TEXT NOT NULL, done_at TEXT, created_at TEXT NOT NULL);
      INSERT INTO alerts VALUES (1,1,'12/31/2026','  [[highlight]]same[[/highlight]]\ntext  '),
        (2,1,'01/01/2027','duplicate is intentional'), (3,999,'02/30/2026',NULL);
      INSERT INTO maintenance (id,client_id,last_talked_date,notes${legacy ? "" : ",follow_up_date"})
        VALUES (1,1,'09/10/2026','duplicate is intentional'${legacy ? "" : ",'01/01/2027'"}),
        (2,2,'09/11/2026',''${legacy ? "" : ",NULL"});
      INSERT INTO client_notes VALUES (1,1,'09/01/2026','existing note','09/02/2026','2026-09-01T16:00:00.000Z');`);
  }
  t.after(() => { if (db.isOpen) db.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { db, dir, options: { dbPath, backupsDir: path.join(dir, "backups") } };
}

test("migration preserves each source and committed WAL data, reconciles fields, and is idempotent", (t) => {
  const { db, options } = fixture(t);
  const before = {
    alerts: db.prepare("SELECT * FROM alerts ORDER BY id").all(),
    maintenance: db.prepare("SELECT * FROM maintenance ORDER BY id").all(),
    notes: db.prepare("SELECT * FROM client_notes").all()
  };
  const result = runMigrations(db, options);
  assert.deepEqual(result.counts, { alerts: 3, maintenance: 2 });
  assert.equal(result.issueCount, 2);
  assert.equal(db.prepare("SELECT count(*) n FROM quick_notes").get().n, 5);
  for (const table of ["alerts", "maintenance"]) {
    assert.deepEqual(db.prepare(`SELECT * FROM ${table} ORDER BY id`).all(), before[table]);
    for (const source of before[table]) {
      const row = db.prepare("SELECT * FROM quick_notes WHERE source_table=? AND source_id=?").get(table, source.id);
      assert.equal(row.client_id, source.client_id);
      assert.equal(row.notes, source.notes);
      assert.equal(row.initial_date, table === "maintenance" ? source.last_talked_date : null);
      assert.equal(row.follow_up_date, table === "alerts" ? source.deadline : source.follow_up_date);
      assert.equal(row.created_at, null);
      assert.equal(row.done_at, null);
      assert.deepEqual(JSON.parse(row.source_payload), { ...source });
    }
  }
  assert.equal(quick.listQuickNotes(db).find((row) => row.client_id === 999).client_missing, 1);
  const preserved = db.prepare("SELECT * FROM client_notes").get();
  assert.deepEqual({ ...preserved }, { ...before.notes[0], follow_up_date: null });
  const backup = new DatabaseSync(result.backupPath, { readOnly: true });
  assert.deepEqual(backup.prepare("SELECT * FROM alerts ORDER BY id").all(), before.alerts);
  assert.equal(backup.prepare("SELECT 1 FROM sqlite_master WHERE name='quick_notes'").get(), undefined);
  assert.equal(backup.prepare("PRAGMA table_info(client_notes)").all().some((column) => column.name === "follow_up_date"), false);
  backup.close();
  assert.deepEqual(runMigrations(db, options), { applied: false });
  assert.equal(fs.readdirSync(options.backupsDir).length, 1);
  assert.throws(() => db.exec("UPDATE alerts SET notes='old write' WHERE id=1"), /migrated to Quick Notes/);
  assert.throws(() => db.exec("DELETE FROM maintenance WHERE id=1"), /migrated to Quick Notes/);
  assert.throws(() => db.exec("INSERT INTO alerts VALUES(4,1,'10\/01\/2026','old writer')"), /migrated to Quick Notes/);
});

test("legacy and empty schemas migrate without inventing a follow-up or creation date", (t) => {
  for (const config of [{ legacy: true }, { empty: true }]) {
    const { db, options } = fixture(t, config);
    runMigrations(db, options);
    if (config.legacy) {
      const row = db.prepare("SELECT * FROM quick_notes WHERE source_table='maintenance' AND source_id=1").get();
      assert.equal(row.initial_date, "09/10/2026");
      assert.equal(row.follow_up_date, null);
      assert.equal(row.created_at, null);
    } else {
      assert.equal(db.prepare("SELECT count(*) n FROM quick_notes").get().n, 0);
      assert.equal(db.prepare("SELECT count(*) n FROM client_notes").get().n, 0);
    }
  }
});

test("backup failure changes no schema or source data", (t) => {
  const { db, dir, options } = fixture(t);
  const badBackupPath = path.join(dir, "not-a-directory");
  fs.writeFileSync(badBackupPath, "occupied");
  assert.throws(() => runMigrations(db, { ...options, backupsDir: badBackupPath }));
  assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name='quick_notes'").get(), undefined);
  assert.equal(db.prepare("PRAGMA table_info(client_notes)").all().some((column) => column.name === "follow_up_date"), false);
  assert.equal(db.prepare("SELECT count(*) n FROM alerts").get().n, 3);
  db.exec("UPDATE alerts SET notes='still writable' WHERE id=1");
});

test("an interrupted import rolls back DDL/data/version and a retry imports once", (t) => {
  const { db, options } = fixture(t);
  db.exec(`CREATE TABLE quick_notes (id INTEGER PRIMARY KEY,client_id INTEGER,initial_date TEXT,follow_up_date TEXT,
    notes TEXT,done_at TEXT,created_at TEXT,source_table TEXT,source_id INTEGER,source_payload TEXT,UNIQUE(source_table,source_id));
    CREATE TRIGGER simulate_interruption BEFORE INSERT ON quick_notes WHEN NEW.source_id=2
      BEGIN SELECT RAISE(ABORT,'simulated interrupted import'); END;`);
  assert.throws(() => runMigrations(db, options), /simulated interrupted/);
  assert.equal(db.prepare("SELECT count(*) n FROM quick_notes").get().n, 0);
  assert.equal(db.prepare("SELECT 1 FROM sqlite_master WHERE name='skinpro_migrations'").get(), undefined);
  assert.equal(db.prepare("PRAGMA table_info(client_notes)").all().some((column) => column.name === "follow_up_date"), false);
  db.exec("DROP TRIGGER simulate_interruption");
  assert.equal(runMigrations(db, options).applied, true);
  assert.equal(db.prepare("SELECT count(*) n FROM quick_notes").get().n, 5);
});

test("two app instances share one migration and one consistent backup", async (t) => {
  const { db, options } = fixture(t);
  const code = `const { DatabaseSync } = require('node:sqlite'); const {runMigrations}=require('./lib/migrations.ts');
    const o=JSON.parse(process.argv[1]); const d=new DatabaseSync(o.dbPath,{timeout:10000});
    console.log(JSON.stringify(runMigrations(d,o))); d.close();`;
  const run = () => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--no-addons", "-r", "./tests/register-ts.cjs", "-e", code, JSON.stringify(options)], { cwd: path.resolve(__dirname, "..") });
    let output = "", error = "";
    child.stdout.on("data", (data) => output += data);
    child.stderr.on("data", (data) => error += data);
    child.on("error", reject);
    child.on("exit", (status) => status === 0 ? resolve(JSON.parse(output)) : reject(new Error(error)));
  });
  const results = await Promise.all([run(), run()]);
  assert.equal(results.filter((result) => result.applied).length, 1);
  assert.equal(db.prepare("SELECT count(*) n FROM quick_notes").get().n, 5);
  assert.equal(fs.readdirSync(options.backupsDir).length, 1);
});

test("Quick Notes share one identity through edit/complete/correct/reopen and live profile details", (t) => {
  const { db, options } = fixture(t, { empty: true });
  runMigrations(db, options);
  const created = quick.createQuickNote(db, { client_id: 2, notes: "[[highlight]]Call[[/highlight]]", primary_phone: "must not persist" });
  assert.equal(created.primary_phone, null);
  assert.equal(created.initial_date, null);
  assert.equal(created.follow_up_date, null);
  assert.ok(created.created_at);
  assert.equal(quick.listQuickNotes(db, { clientId: 2, includeDone: true })[0].id, created.id);
  quick.updateQuickNote(db, created.id, { done: true });
  assert.equal(quick.listQuickNotes(db).length, 0);
  assert.equal(quick.getQuickNote(db, created.id).done_at, todayCalendarDate());
  quick.updateQuickNote(db, created.id, { done_at: "02/29/2024" });
  const repeated = quick.updateQuickNote(db, created.id, { done: true });
  assert.equal(repeated.done_at, "02/29/2024");
  assert.equal(repeated.created_at, created.created_at);
  assert.equal(quick.listQuickNotes(db, { clientId: 2, includeDone: true }).length, 1);
  assert.equal(db.prepare("SELECT count(*) n FROM client_notes").get().n, 0);
  quick.updateQuickNote(db, created.id, { done: false });
  assert.equal(quick.listQuickNotes(db)[0].id, created.id);
  db.prepare("UPDATE clients SET primary_phone=?, email=? WHERE id=2").run("555-0199", "updated@example.invalid");
  assert.equal(quick.getQuickNote(db, created.id).primary_phone, "555-0199");
  assert.equal(quick.getQuickNote(db, created.id).email, "updated@example.invalid");
  const switched = quick.updateQuickNote(db, created.id, { client_id: 1 });
  assert.equal(switched.primary_phone, "555-0101");
  assert.equal(switched.notes, created.notes);
  assert.equal(quick.listQuickNotes(db, { clientId: 2, includeDone: true }).length, 0);
  assert.throws(() => quick.updateQuickNote(db, created.id, { done: false, done_at: "09/01/2026" }), /same completion state/);
  assert.throws(() => quick.createQuickNote(db, { client_id: 999 }), /Client not found/);
  for (const client_id of [null, 0, -1, 1.5, "", {}, "1x"]) assert.throws(() => quick.createQuickNote(db, { client_id }), /positive integer/);
});

test("date validation, null dates, legacy repairs and chronological sorting", (t) => {
  assert.equal(isCalendarDate("02/29/2024"), true);
  for (const date of ["02/29/2023", "02/30/2026", "13/01/2026", "00/01/2026", "2026-01-01", "01/01/0000", "1/1/2026"]) assert.equal(isCalendarDate(date), false);
  assert.ok(calendarDateKey("12/31/2026") < calendarDateKey("01/01/2027"));
  const { db, options } = fixture(t);
  runMigrations(db, options);
  const orphan = quick.listQuickNotes(db).find((row) => row.client_id === 999);
  assert.equal(quick.updateQuickNote(db, orphan.id, { notes: "Preserved legacy date" }).follow_up_date, "02/30/2026");
  assert.throws(() => quick.updateQuickNote(db, orphan.id, { follow_up_date: "02/30/2026" }), /valid calendar date/);
  assert.equal(quick.updateQuickNote(db, orphan.id, { follow_up_date: null }).follow_up_date, null);
  assert.equal(quick.listQuickNotes(db)[0].follow_up_date, "12/31/2026");
});

test("ordinary note dates stay independent and completion edits preserve creation/text", (t) => {
  const { db, options } = fixture(t, { empty: true });
  runMigrations(db, options);
  const text = "  Original [[highlight]]text[[/highlight]]\ncontinued  ";
  const created = ordinary.createClientNote(db, { client_id: 1, date_seen: "09/01/2026", notes: text, follow_up_date: "12/31/2026" });
  assert.equal(quick.listQuickNotes(db).length, 0);
  const updated = ordinary.updateClientNote(db, created.id, { done_at: "09/02/2026", follow_up_date: null });
  assert.equal(updated.notes, text);
  assert.equal(updated.created_at, created.created_at);
  assert.equal(updated.follow_up_date, null);
  assert.equal(ordinary.updateClientNote(db, created.id, { done: true }).done_at, "09/02/2026");
  assert.equal(ordinary.updateClientNote(db, created.id, { done_at: null }).done_at, null);
  assert.throws(() => ordinary.updateClientNote(db, created.id, { date_seen: "02/30/2026" }), /valid calendar date/);
  assert.throws(() => ordinary.updateClientNote(db, created.id, { done_at: "2026-09-02" }), /valid calendar date/);
  assert.throws(() => ordinary.createClientNote(db, { client_id: 1, date_seen: "09/01/2026", notes: "[[highlight]][[/highlight]]" }), /notes are required/);
});

test("client deletion cleans canonical/history and retired FK rows atomically, reinstating guards", (t) => {
  const { db, options } = fixture(t);
  runMigrations(db, options);
  assert.equal(db.prepare("PRAGMA foreign_keys").get().foreign_keys, 1);
  assert.throws(() => deleteClientNotesAndReminders(db, 1), /requires a database transaction/);
  assert.throws(() => withTransaction(db, "DEFERRED", () => { deleteClientNotesAndReminders(db, 1); throw new Error("abort deletion"); }), /abort deletion/);
  assert.equal(db.prepare("SELECT count(*) n FROM alerts WHERE client_id=1").get().n, 2);
  assert.throws(() => db.exec("DELETE FROM alerts WHERE id=1"), /migrated to Quick Notes/);
  withTransaction(db, "DEFERRED", () => {
    deleteClientNotesAndReminders(db, 1);
    db.prepare("DELETE FROM clients WHERE id=1").run();
  });
  for (const table of ["quick_notes", "client_notes", "alerts", "maintenance"]) {
    assert.equal(db.prepare(`SELECT count(*) n FROM ${table} WHERE client_id=1`).get().n, 0);
  }
  assert.equal(db.prepare("SELECT count(*) n FROM maintenance WHERE client_id=2").get().n, 1);
  assert.throws(() => db.exec("DELETE FROM maintenance WHERE client_id=2"), /migrated to Quick Notes/);
  assert.equal(runMigrations(db, options).applied, false);
  assert.equal(db.prepare("SELECT count(*) n FROM skinpro_migrations WHERE version=?").get(QUICK_NOTES_MIGRATION).n, 1);
});
