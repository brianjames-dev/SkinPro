# Session-retention checks

Run `npm run test:session` from `src` for the unsaved-editor registry tests.

Run `npm run test:session:browser`, then open `http://127.0.0.1:3107` for sixteen self-running browser checks. The results appear on the page. Stop the server with Ctrl+C afterward.

The browser fixture loads the actual session shell, visibility provider, modal, query hook and unsaved-change controls. It replaces the two application views and Next navigation with small in-memory fixtures; it never loads the database or calls application APIs. The server serves only an explicit list of UI source files and installed React runtime files.

Coverage: lazy mount and draft retention, nested portal visibility, per-panel scroll restoration, route query isolation and old URL normalization, dashboard/workspace round trips and authentication reset, protection of inactive drafts on refresh, failed-save retries, client directory refresh without state loss, one-line directory cells and accessible overflow text using the actual stylesheet, actual note-editor retention and client autofill, completion-date corrections, shared note mutations, in-place editing through failures and background deletion, and shared client search with guarded client changes.

These checks complement integration testing of the real Next routes and application forms; the fixture does not simulate the full Next router or actual API requests.
