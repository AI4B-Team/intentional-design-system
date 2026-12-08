# GoHighLevel v2 Integration

## Before
- User-level GHL connections stored plaintext API/access/refresh tokens in browser-readable rows, and the browser wrote keys directly.
- The edge function used the legacy v1 API; settings test/sync actions and dialer connected state were simulations. Snapshot configuration and workflow IDs were invented.

## Implemented
- Organization-level connection status, with explicit safe-column reads; authenticated/anonymous users cannot read legacy token columns or the server-only secret table, or directly change connections.
- Connect validates the GHL location before an atomic token/metadata save. JWT and exact active organization membership are required. Owners/admins alone connect, disconnect, or change settings. No fallback to another organization.
- Private Integration bearer authentication and Version 2021-07-28 at services.leadconnectorhq.com. Contact upsert, real pipeline/custom-field discovery, optional opportunity create/update, calendar appointment writes and explicit workflow IDs use v2 endpoints.
- Single property/contact and selected bulk pushes, 20-row claimed server batches, bounded progress/summary, workspace logs, status/date filters, individual retries, retry-all-failed and resume-pending.
- Shared database request slots enforce eight requests/second per location and 200,000/day across concurrent invocations. 429 retry deadlines honor Retry-After; transient failures retry up to five queue attempts. Provider response bodies are never echoed/logged.
- Default source REAL ELITE; real-elite/status/contact-type tags; name split and contact/address mapping with optional custom fields.
- No-connection controls link to Settings. Unsupported snapshot import/export, workflows without known IDs, two-way sync and dialer GHL automation are disabled with ComingSoon.

## Recorded migrations
- `0019_secure_ghl_v2_connections_queue.sql`: server-only credential table and grants/RLS; safe credential copy before nulling old fields; active-membership resolution for legacy null organizations; no row deletion; deactivate duplicates; unique organization index when safe and one-active index always; safe-column authenticated reads; per-lead status/error/opportunity IDs; queue/log policies; shared location rate slots and atomic queue claiming; exception-isolated enqueue-only lead triggers.
- `0020_ghl_atomic_connection_actions.sql`: service-only atomic connection save and disconnect. Disconnect clears token, marks inactive and disables automatic push without deleting history.
- `0021_ghl_queue_lead_pending_status.sql`: enqueue-only lead triggers also record Pending status inside their exception-isolated block.
- All three changes apply to this draft now and to the app on acceptance. This draft's test/example rows do not move to the app. Original plaintext columns remain, marked deprecated.

## Outstanding: automatic push scheduler
Audit Pass 1 attempted the sanctioned authenticated-cron marker through the database tool, which refused: **“Agent SQL cannot author HTTP cron jobs in a draft. Use create_http_schedule if it is available: it holds the schedule in the draft, and the schedule starts on main after the draft is accepted. SQL-only cron.schedule tasks remain supported.”** No `create_http_schedule` tool is exposed in this session. No scheduler was created; the automatic toggle and server gate remain disabled. Empty drains now perform one queue count and return without claiming jobs or calling GHL.

Bulk enqueue skips pending/processing conflicts and reports `queued` and `already_pending`. Client selections are split into 500-ID requests with aggregated progress. Settings push-all is explicitly labeled, shows the workspace's unpushed property count capped at 500 per run, and requires confirmation.

Audit verification: 117 tests passed, 6 pre-existing integration tests skipped; lint zero errors (740 existing warnings). Signed-in Settings showed Not connected with the Connect form; selected properties and contacts showed Connect GHL. Dispo, D4D, Renovations, Marketplace, Documents, Appointments, Dialer and e-sign pages rendered without runtime exceptions (D4D correctly reported unavailable browser location permission). Managed empty drain returned HTTP 200 in 0.37 seconds; invalid scheduler credential returned 401. This verifies the endpoint, not a scheduled invocation or real GHL delivery.

Provisioning was refused with **“Agent access to secrets is not allowed.”** The combined Vault/scheduler migration was not recorded or applied. There is no approvable operation in that refusal and no scheduler write operation exposed by the CLI. Existing `LOVABLE_CRON_SECRET` is available to edge functions, so no new random secret is needed. Manual pushes and Resume Pending work; the automatic toggle is intentionally disabled.

A privileged project operator must provision a bounded queue scheduler using the project's existing managed cron credential:
1. Store/reference `LOVABLE_CRON_SECRET` in server-only Vault storage; do not put it in a frontend-readable table, source code, or cron command literal.
2. Wake `ghl-sync` with `{ "action": "drain_queue" }` on enqueue, authenticated with `Authorization: Bearer <managed runtime credential>`. The function validates the managed credential with the shared cron-auth helper.
3. Arm a single per-minute retry schedule only while pending/processing jobs exist; unschedule it immediately after drain. No permanent polling job. Pending jobs can wait at most one minute between retry checks; each active minute consumes compute. Delayed provider retries must retain their `available_at` deadlines.
4. Keep scheduler/wake errors isolated from inserts. The lead triggers must remain enqueue-only.
5. After verifying the server-only scheduler and a HTTP 200 invocation, set edge secret/config `GHL_QUEUE_SCHEDULER_READY=true` and enable the toggle in the UI. This flag is not a credential and must not replace authenticating scheduler requests.

## User setup
Enter a GHL Private Integration token and Location ID in Settings → Integrations → GoHighLevel, not in chat. Scopes:
- contacts.write
- contacts.readonly
- opportunities.write
- opportunities.readonly
- locations.readonly
- locations/customFields.readonly

Calendar appointment synchronization additionally needs `calendars/events.write` and a Calendar ID. Workflow triggering additionally requires the provider's workflow-access scope and an actual workflow ID; no invented IDs are offered.

## Verification
- GHL mapping/provider regression tests cover v2 version, admin roles, default field/source/tag values, required dedupe identity, custom mappings, bounded body/batches, Retry-After and safe failures.
- Authenticated REST SELECT on api_key, access_token, refresh_token and private_token returns 403; safe metadata SELECT returns 200.
- Signed-in function checks: disconnected push 409, missing connect token 400, wrong organization 403, body >65,536 bytes 413.
- Signed-in preview: Not connected + token/location form; selected properties and contacts expose Connect GHL.
- External GHL success and connected pipeline/opportunity readback are not verified: no real GHL token/Location ID supplied. Unit provider tests are mocks, not proof of delivery.

Final checks: 109 tests passed, 6 existing tests skipped; full lint has zero errors (existing warnings remain).

Final live checks: managed-credential drain returned HTTP 200 (empty queue), invalid scheduler credential returned 401; property/contact detail Connect GHL states verified; mobile GHL panel has no horizontal overflow; no runtime errors in the final preview flow. Automatic scheduling is not installed.
