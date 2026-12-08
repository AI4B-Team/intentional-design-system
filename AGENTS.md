# Architecture Rules

- Keep workspace membership and permissions sourced from authenticated backend responses, never browser storage; retain verified rows in memory during transient refresh failures.
- Workspace loads use abortable requests, bounded waits, and backoff retries; failed requests must not be interpreted as missing membership.
- Background lead schedules and scraper-to-grader calls use the managed cron credential, and grading writes are bounded batches to avoid one request per lead.
- Communications view and channel controls use accessible icon-only design-system buttons with tooltips, preserving their filter callbacks.
- Sign-in actions must bound UI waiting and release pending controls on rejection or timeout; session events remain authoritative for late successful sign-ins.
- E-signature recipient access uses SHA-256-hashed tokens through edge functions, private org-prefixed storage, and append-only audit events so raw signing credentials and documents are never publicly exposed.
- Public signing loads through a separate lazy entry without auth providers or telemetry, keeping recipient tokens out of app-shell monitoring.
- Terminal e-signature token hashes remain solely for friendly closed-state responses; envelope status and routing checks always reject further access or signing.
- Recipient views are counted atomically in PostgreSQL, debouncing only same-IP/device reloads within 30 seconds.
