# SkinPro Web

Local Next.js UI backed by the existing SkinPro SQLite database and SkinProData folder.

Prereqs
- Node.js 24 LTS recommended. Supported versions are 22.16 or later in the 22.x line, or 24 and above, with built-in SQLite enabled.
- Run the current desktop app at least once so it creates SkinProData and the pointer file
- Set `SKINPRO_PIN` to enable the access gate

Security config
- `SKINPRO_PIN` access PIN for the web UI and API
- `SKINPRO_AUTH_TTL_MINUTES` cookie TTL (default: 10080 = 7 days)
- `SKINPRO_AUTH_SECRET` optional HMAC secret override
- `SKINPRO_AUTH_DISABLED=1` to bypass auth (local dev only)
- `SKINPRO_QR_TOKEN_TTL_MINUTES` QR upload token TTL (default: 10)
- `SKINPRO_QR_LAN=1` to allow LAN QR links (default is localhost only)

Config lookup order
1) `SKINPRO_DATA_DIR` env var (optional override)
2) `~/.skinpro_config_location.json` pointer created by the desktop app

If `paths.json` is missing, the API will create it using defaults to match current behavior.

Run
- `npm ci`
- `npm run dev`

## Updating an existing Windows installation

SkinPro now uses [SQLite built into Node.js](https://nodejs.org/api/sqlite.html). If Windows Application Control blocked `better_sqlite3.node`, leave the policy enabled. The update uses your existing database and data folder.

1. Save any open work and stop the running SkinPro server. Closing the browser alone leaves the server running.
2. Run `Update_SkinPro.bat` once the update is available on your branch. It pulls code only.
3. In a new Command Prompt, check `node -v`. If the version is unsupported, install [Node.js 24 LTS](https://nodejs.org/en/download) and open a new Command Prompt.
4. In the repository's `src` folder, run `npm ci` once to refresh the installed packages.
5. Start `Run_SkinPro.bat` and verify that Quick Notes loads and searches existing notes.

## Database upgrades
- Database upgrades ship with the application. After updating the app, its first database access automatically runs any pending migration for that installation's database. No manual database command or per-installation import script is required.
- The Quick Notes migration is recorded as `20260914_quick_notes_v1` in `skinpro_migrations`. It combines every existing Alert and Maintenance entry into `quick_notes`, preserves source-qualified IDs, text/highlights and dates, and adds optional follow-up dates to ordinary client notes. Imported reminders remain active; unknown creation/contact dates remain unknown.
- Before any migration schema/data change, the app takes a consistent SQLite snapshot, including committed WAL contents, at `SkinProData/backups/skinpro-before-20260914_quick_notes_v1-<uuid>.db`. The actual configured data directory may differ; the exact backup path is recorded in `skinpro_migrations.backup_path`.
- Backup and migration run behind a SQLite write lock. Full source counts/field comparisons must match before commit. A failed backup or migration refuses the app's database connection, leaves the migration unapplied, and permits a later retry. Concurrent app instances cannot import the same database twice.
- Historical malformed dates or unresolved client references are retained and recorded in `skinpro_migration_issues` for review. Similar entries are never deduplicated by text/client/date.
- The original `alerts` and `maintenance` tables remain inactive migration sources; database guards reject old writes. Their old API endpoints return `410 Gone`. Explicit client deletion still removes that client's canonical, ordinary-note and retired-source rows in one transaction.
- Keep the pre-migration backup during rollout. Restore it only with the app stopped and before accepting new changes, or reconcile later edits first: restoring an old snapshot after new edits would lose those edits. Reinstalling old app code is not a rollback of an upgraded database.

## Notes
- Dashboard and client workspace tabs keep selections and unsaved drafts for the current open app session. Save changes before refreshing or closing the app; drafts are not persisted after a reload.
- PDF generation uses `SkincareByAmelia.png` in the repo root.
- Use `[[highlight]]` and `[[/highlight]]` in directions to highlight text in PDFs.
- QR uploads default to localhost; use `SKINPRO_QR_HOST` or `SKINPRO_QR_LAN=1` to enable LAN QR links.
- Prescription templates are stored in `SkinProData/prescriptions/templates.json`.

## Endpoints
- `GET /api/health`
- `GET /api/clients?limit=25&q=search`
- `GET /api/clients/[id]`
- `POST /api/clients`
- `PATCH /api/clients/[id]`
- `DELETE /api/clients/[id]`
- `GET /api/clients/[id]/health`
- `PUT /api/clients/[id]/health`
- `GET /api/appointments?client_id=123`
- `POST /api/appointments`
- `GET /api/appointments/[id]`
- `PATCH /api/appointments/[id]`
- `DELETE /api/appointments/[id]`
- `GET /api/quick-notes` (active items; optional `client_id=123&include_done=1` for client history)
- `POST /api/quick-notes`
- `GET /api/quick-notes/[id]`
- `PATCH /api/quick-notes/[id]` (partial text/dates, `done: true/false`, or an editable `done_at` calendar date)
- `DELETE /api/quick-notes/[id]`
- `GET /api/notes?client_id=123`
- `POST /api/notes`
- `PATCH /api/notes/[id]`
- `DELETE /api/notes/[id]`
- `GET /api/photos?client_id=123&appointment_id=456`
- `POST /api/photos`
- `PATCH /api/photos/[id]`
- `DELETE /api/photos/[id]`
- `GET /api/photos/[id]/file`
- `GET /api/clients/[id]/profile-picture`
- `POST /api/clients/[id]/profile-picture`
- `GET /api/prescriptions?client_id=123`
- `POST /api/prescriptions`
- `GET /api/prescriptions/[id]`
- `PATCH /api/prescriptions/[id]`
- `DELETE /api/prescriptions/[id]`
- `GET /api/prescriptions/[id]/file`
- `POST /api/prescriptions/[id]/copy`
- `GET /api/prescriptions/templates`
- `POST /api/prescriptions/templates`
- `DELETE /api/prescriptions/templates/[id]`
- `GET /api/uploads/qr?token=...`
- `POST /api/uploads/qr?token=...`
- `GET /api/uploads/profile?token=...`
- `POST /api/uploads/profile?token=...`
- `GET /api/uploads/qr-code?mode=photo&client_id=123&appointment_id=456`

## PDF prototype
- `npm run pdf:prototype`
- Output: `src/tools/out/prescription_2col.pdf`

## Regression checks
- `npm test` runs backend, PDF/share and session-store regression checks.
- `npm run test:sqlite` runs database and API tests with native add-ons disabled to check that database access only needs built-in SQLite.
- Backend migration/API checks use isolated synthetic databases, including older schemas, concurrent startup, rollback and backup failures. They do not open the configured studio database.
- `npm run test:session:browser` serves sixteen synthetic browser checks at `http://127.0.0.1:3107`; open the page to run them, then stop the server with Ctrl+C. See [the browser fixture guide](tools/session-retention/README.md) for coverage and limitations.
