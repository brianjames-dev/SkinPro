# Decisions

- Next.js app router + local Node API; SQLite + SkinProData remain the source of truth.
- better-sqlite3 for sync, single-user local DB access; Node 20 LTS pin.
- Prescriptions: pdfkit output, templates in `SkinProData/prescriptions/templates.json`, unique file paths.
- Uploads: QR via LAN IP with `SKINPRO_QR_HOST` override; EXIF normalization via `sharp`.
- On-demand tables/columns: `client_products`, `client_notes`, `prescriptions.is_current`, `clients.start_date`.
- Tab routing uses query params to preserve `clientId` and allow back/forward.
- Prescriptions: header supports optional second line (`ColX_Header2`); steps use a single product field.
- Highlighted text uses `[h]` tokens with a shared `HighlightTextarea` overlay component across edit surfaces.
- Maintenance dashboard uses a dedicated `maintenance` table and API endpoints, separate from alerts.
- Prescription QR share uses single-use tokens (10 min TTL) stored in `share_tokens`, served as PNG for mobile download.
- Prescription share PNG rendering uses `pdfjs-dist` + `@napi-rs/canvas` via a dedicated Node script to rasterize the first PDF page.
- Unsaved changes handling uses a shared guard hook + prompt component registered per section to standardize exit confirmations.
- Legacy desktop/Tkinter code moved under `legacy/`; the active web app now lives in `src/`.
- News dashboard uses Google News RSS with `fast-xml-parser`, cached JSON under `SkinProData/news/` and keyword-weighted ranking for facials/electrolysis.
- Track `src/lib` in git; narrow ignore to `/lib/` so core shared code ships across machines.
- Local HTTPS dev certs are machine-specific; ignore `src/.certs/` and avoid committing private keys.
- Dev tunnel uses `npm_execpath` when available (spawn `node` + npm CLI) and falls back to `npm.cmd` on Windows.
- Prescription share-page image loads no longer consume share tokens; tokens remain time-limited to avoid invalidating links through browser retries or React dev double-loads.
- Date fields use a shared web `DateInput` component that preserves MM/DD/YYYY app data while exposing a native calendar picker in the input frame.
- Maintenance entries now store `follow_up_date`; existing rows are backfilled from `last_talked_date`, which is now displayed as the Initial date while Timeline counts down from Follow Up.
- TypeScript path aliases are configured with `paths` only; deprecated `baseUrl` was removed to stay compatible with TypeScript 7.0.
- Plain CSS side-effect imports are declared in `src/css.d.ts`; CSS Modules remain covered by Next's generated types.
- Prescription editor data remains rectangular for UI and PDF output; single-cell insert/delete shifts one column's cells while padding rows as needed.
- Fully-empty trailing prescription rows created by single-cell shifts are trimmed immediately; explicit Add Row remains the way to keep a new blank row.

## 2026-07-01 — Public surface for phone token flows

- **Decision**: Only exact public paths for token-bearing phone UX: `/api/uploads/qr`, `/api/uploads/profile`, `/prescriptions/share`, `/api/prescriptions/share-image`, `/api/prescriptions/share`. QR minting (`/api/uploads/qr-code`) and share-token issuance require an authenticated staff session.
- **Rationale**: Prior `startsWith("/api/uploads/qr")` treated `/api/uploads/qr-code` as public, allowing unauthenticated token minting. Share pages must remain PIN-free for patients while staff actions stay gated.
- **Trade-off**: Share tokens are single-use on first successful image render (reload needs a new QR); preferred over multi-use within TTL for PHI.

## 2026-09-14 — Confirmed feature architecture (implementation pending)

- **Quick Notes consolidation:** combine Alerts and Maintenance in one canonical Quick Notes store through an automatic, versioned migration. Back up and reconcile all source data, preserve source-qualified identities and unknown historical dates, and prevent duplicate imports. This supersedes the separate active Alerts/Maintenance workflow when implemented.
- **One Quick Note, multiple views:** the global list shows unfinished Quick Notes; client-specific note views show that client's active/completed Quick Notes alongside ordinary Client Notes. Edits target the same underlying record. Mark done sets an editable completion date; reopening clears it and restores the item to the active queue. No copy/delete transfer is needed, and ordinary Client Notes need not be migrated into a universal table.
- **Linked client details:** selecting a client automatically fills their phone and other relevant known profile details. Resolve those details from the client relationship; missing phone and Initial/Follow Up dates are allowed. Clear stale values when selection changes and do not infer unrelated dates or overwrite note text from profile data.
- **Client Notes:** retain both the standalone client-search tab and profile entry point with shared controls. Created dates are automatic/read-only; completion dates are editable; an optional Client Note follow-up date alone does not create a Quick Note.
- **Session state:** retain tab selections, drafts, and view state in memory across dashboard/workspace navigation while the app remains open. Keep saved data synchronized without replacing unfinished drafts. Persistence through refresh/restart is outside this release.
- **PDF fidelity:** extend existing highlight markers to product names and both editable header lines. Use generator layout checks before replacing/exporting PDFs; known missing content requires correction and preserves the draft and prior saved PDF.
- **Multipage sharing:** deliver multipage prescriptions as complete PDFs through the token-gated QR flow, superseding first-page-only PNG delivery for multipage documents. Preserve token expiry/authenticated issuance and verify reliable complete-file loading.
- **News retirement:** remove News code, navigation, dedicated styling/configuration, and its exclusive parser dependency. The earlier RSS/cache architecture is retired; removal is implemented.

All product decisions are confirmed in `.agent/FEATURE_PLAN.md`; completion of individual implementation milestones is recorded below and in STATUS.

## 2026-09-14 — Automatic Quick Notes migration implemented

- **Startup boundary:** `getDb()` runs the versioned `20260914_quick_notes_v1` migration before exposing a connection. Each installation upgrades its own configured SQLite database on first database access after the app update; there is no manual migration command for the end user.
- **Backup and concurrency:** acquire `BEGIN IMMEDIATE`, take a consistent committed-data snapshot through a second read-only SQLite connection with `VACUUM INTO`, then perform schema/import/reconciliation under the same write lock. Backups use `<dataDir>/backups/skinpro-before-20260914_quick_notes_v1-<uuid>.db`; the exact path and aggregate reconciliation results are stored in the migration ledger. Backup or migration failure leaves the migration unapplied and the app connection unavailable rather than exposing partial data.
- **Record preservation:** canonical `quick_notes` stores source table/ID with a unique constraint, original source payload, original text/dates and nullable unknown timestamps. Import uses source tables directly without a client JOIN; malformed dates and unresolved relationships are retained in the result and recorded as migration issues. Source counts and each mapped field are verified before committing; retries and concurrent app instances cannot duplicate an import.
- **Legacy sources and deletion:** retain the retired source tables and reject their writes with database triggers; old HTTP endpoints return 410. An explicit client deletion removes its canonical/ordinary notes and corresponding retired rows transactionally, temporarily lifting and restoring only the retired DELETE guards under the write lock so historical foreign-key cascades cannot block deletion. Other clients' rows and write guards remain intact.
- **Rollback boundary:** the consistent pre-migration backup remains the recovery point. After users make new edits, rollback must reconcile those edits; simply restoring the old snapshot or reinstalling old code would not preserve post-upgrade changes.
- **Dates and completion:** calendar values remain validated `MM/DD/YYYY`, distinct from ISO creation timestamps. A repeated `done: true` preserves an existing corrected completion date; `done: false` clears it. Profiles and the active queue reference the same Quick Note; ordinary note follow-up dates never create reminders.
- **Verification:** synthetic tests cover older/missing source schemas, WAL backup contents, backup failure, interrupted import rollback, two concurrent app instances, API startup without a manual migration call, source-identity collisions, unknown/malformed historical values, completion/reopening, contact autofill and client cleanup. A supplied database copy reconciled 6 Alerts + 4 Maintenance entries to 10 Quick Notes with all 12 original tables preserved and no reported migration issues.

## 2026-09-14 — Shared notes, retained editing sessions, and PDF fidelity implemented

- The active Quick Notes queue and both Client Notes entry points use canonical APIs with shared controls. Event invalidation refreshes saved records on visible panels without replacing editor drafts. Historical edits PATCH only changed fields.
- A root layout session keeps lazily visited dashboard and client workspace panels mounted; nested activity context suppresses hidden portals and side effects. Query synchronization respects the active route and browser history. Resource request generations and client identity reject obsolete responses.
- Multiple paused drafts are checked in sequence when changing clients. Info and Health share a save operation so switching those tabs cannot drop a pending edit. Browser-close protection checks the whole session registry.
- PDF preflight uses the same rich-text font metrics as drawing. Products are no longer truncated, headers wrap, and oversized steps/unsupported glyphs return field-specific errors before file publication. The client popup retains text and links to the offending field.
- Multipage QR transfers deliver the complete original PDF; single pages retain PNG sharing. A shared in-flight Blob request prevents duplicate single-use token consumption during React Strict Mode setup.
- News code and its exclusive parser dependency are removed. Old tab bookmarks normalize to the current default.

## 2026-09-14 — Shared search and note/directory UI refinements

- Client Notes and the client workspace use one `ClientSearch` component built from the existing workspace search controls, result menu, keyboard hook and CSS. Search text is separate from selected-client state; only result selection invokes the owning view's unsaved-change guard. The workspace retains its Add Client action.
- Follow-up: Client Notes Clear also clears the loaded client via an optional explicit Clear callback on the shared search component. The owning view uses its existing unsaved-change guard for this reset. Internal query clearing after selection does not invoke the callback; workspace Clear keeps its existing search-only behavior.
- Existing note editors replace the read view inside the same keyed card. If a background update removes the saved record, its editor snapshot remains mounted until the user closes it, preserving unsaved work. New-note creation remains a separate form.
- Note highlighting reuses the PDF editor's yellow button class. Done-date locking reuses the original icon component, with the icon button outside the checkbox label so unlocking cannot accidentally toggle Done.
- Directory cells use a fixed table layout and single-line overflow. Full values render in a body-level tooltip on hover/focus, keeping row height constant and avoiding clipping by the directory's scroll container. Tooltip visibility follows the active panel.

## 2026-12-17 — Use SQLite built into Node.js

- Windows Application Control blocked the external `better_sqlite3.node` binary. Use `node:sqlite` for synchronous database access, backups, tests and seeding. This supersedes the Node 20 and better-sqlite3 decision. Recommend Node 24 LTS. Node 22.16+ in the 22.x line also provides the required busy timeout and transaction state.
- Keep the configured database, WAL mode, foreign keys and existing migration history. Open with SQLite's `mode=rw` so a missing file cannot become an empty database. Explicit transactions preserve the original lock modes and roll back failed writes.

## 2026-12-17 — Windows update and launch

- Update and Run share a setup helper. Git can replace the old batch file while it runs, so the updater keeps the original header length and Run finishes setup if Windows stops at the old end of file.
- Reuse compatible x64 Node.js and npm, otherwise verify a pinned Node.js 24 Windows ZIP against its official SHA-256 digest and install it per user. The Windows image package needs x64. Scope PATH to the launcher and its children. Refresh the release, download URL and digest together when updating the pinned runtime.
- Stage `npm ci` in a temporary folder and swap packages only after verifying the Next.js files. The runtime and both manifests determine when to reinstall. The updater never starts a database migration or changes Windows security settings.
