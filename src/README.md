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

1. Save your work and close the SkinPro server window. Closing the browser alone leaves the server running.
2. Double-click `Update_SkinPro.bat` in the SkinPro folder and wait for it to finish. If the old updater closes after downloading the new files, continue to step 3.
3. Double-click `Run_SkinPro.bat`. It finishes any pending setup before opening SkinPro. Check that Quick Notes loads.

The existing updater downloads its own replacement with Git. You do not need to edit the batch file, run terminal commands, or change Windows security settings. If setup fails, keep the error message, check your internet connection and retry the updater. If Windows blocks the runtime, ask your administrator for an approved Node.js 24 x64 installation.

Both launchers use a compatible x64 Node.js and npm when available. Otherwise they download the [official Windows x64 Node.js 24 ZIP](https://nodejs.org/en/download/archive/v24.24.0), verify its pinned SHA-256 checksum and install it under `%LOCALAPPDATA%\SkinPro`. This copy is private to SkinPro. The machine-wide Node installation and PATH stay unchanged. The launchers run `npm ci` on first setup, when the runtime or package files change, or if key Next.js files are missing. Downloads are staged separately from the active packages. These steps leave the configured database and data folder in place.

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
