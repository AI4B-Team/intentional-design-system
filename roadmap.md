# Roadmap

## Appointments Draft
- [x] Apply appointment audit: webhook workspace fallback/errors, remove dead hooks/modals, Calendar deduplication, nullable readers; 70 tests passed, lint zero errors, automatic preview compilation passed, signed-in standalone appointment readback verified
- [x] Preserve appointment rows; enforce active workspace membership and same-workspace links
- [x] Shared appointment query/mutations, real page controls, Calendar and record integration
- [x] Verify reminder delivery configuration; implement honest in-app reminders (external sender configuration unavailable)
- [x] Helper tests, lint, and signed-in CRUD/calendar/link/isolation checks

- [x] Final e-sign audit: organization cascade deletion, regression tests, 19 live signing/routing/template/terminal/reminder checks, and production handoff
- [ ] Final release verification: exact standalone frontend typecheck/build, delivered email, hourly HTTP cron, and post-publish signing — blocked by environment restrictions / production configuration; see docs/esign-final-audit.md

- [x] Investigate stuck sign-in: verify account dashboard access after Cloud recovery; bound waiting and restore retry on errors
- [x] Reduce backend load: slow dashboard auto-refresh (30s → 2 min, 1 min → 5 min)
- [x] Stop the workspace check re-running (and dimming the page) on every sign-in token refresh
- [x] Bound workspace loading with a timeout, backoff retry, and connection-trouble notice; retain verified rows in memory only
- [ ] Verify restored lead-job schedules and fresh scores — blocked while Lovable Cloud is restarting
- [ ] Only wake the scheduled-calls job while calls remain pending — blocked while Lovable Cloud is restarting; existing timing unchanged
- [x] Top menu buttons (Communications page): icons only, labels moved to tooltips; verified controls at desktop and phone sizes
- [ ] Verify signed-in Transactions and Communications pages with real data — blocked by backend unavailability
- [x] Phase 1 e-signatures: org-scoped tables, private storage, tokenized signing APIs, PDF completion, email fallback, hourly expiration, and verification
- [ ] Schedule hourly HTTP reminder sender — blocked: secure managed-credential provisioning was refused (agent access to secrets is disabled); pg_cron/pg_net exist, expiration remains active
- [ ] Configure RESEND_API_KEY and ESIGN_FROM_EMAIL for e-signature delivery — user action required; copyable signing links work meanwhile
- [x] Phase 2 backend: multi-party routing, sender self-signing, saved signatures, and complete open logs
- [x] Phase 2 sender UI: real envelopes, PDF field placement, recipient management, request actions, templates, and signature settings
- [x] Verify Phase 2 with typecheck, focused tests, deployed edge-function checks, and signed-in browser flows
- [x] Confirm pre-draft typecheck baseline; fix the old Vite plugin typing error and verify no regeneration-introduced errors
- [x] Phase 3: public signing, sender actions, completion and audit verification
- [x] Phase 3: legacy cleanup and full-flow tests; reminder scheduling blocker tracked above

- [x] Phase 4: signed-record tamper protection, immutable storage, and authenticated 15-minute reminder fallback
- [x] Phase 4: atomic signing, PDF limits/rotation, notification fallback checks, UI flow, tamper checks, and tests
- [ ] Phase 4: hourly HTTP reminders — secure Vault provisioning refused by database role; no approvable scheduler operation available
- [ ] Phase 4: production esign-documents bucket — requires production-authorized Storage API creation; bucket writes in migrations are prohibited
- [ ] Phase 4: security scan and separate production-build verification — scanner cannot target this draft; compilation is environment-managed

## Dialer Module Audit Follow-ups
- [x] Audit specified toasts: disabled unsupported settings/offer/local-import actions; confirmed notes save and real transfer backend; prevented unconfigured calls
- [x] Harden calls, queue, and inbox workspace write policies without changing records; live rejected-insert and inbox-move tests passed
- [x] Log unavailable email/SMS attempts; signed-in HTTP responses and activity readbacks verified; 88 unit tests and 5 live permission tests passed; lint zero errors

## GHL v2 Draft
- [x] Audit Pass 1: sanctioned scheduler attempted (draft HTTP cron refused; create_http_schedule unavailable); idempotent enqueue, confirmed counted push-all, 500-ID chunks; 117 tests passed/6 pre-existing skipped, lint zero errors, signed-in Settings/disconnected controls and all eight requested pages loaded, empty managed drain HTTP 200 in 0.37s
- [x] Secure organization connection metadata and server-only tokens; safely backfill legacy credentials
- [x] Upgrade existing edge function to v2; validated admin actions, bounded queue, throttling and logs
- [x] Wire real settings, mappings, pipeline picker, push/retry/status controls; remove GHL simulations
- [x] Verify permissions, 109 tests, lint (zero errors), signed-in preview and managed drain HTTP 200; document required GHL credentials
- [ ] Enable automatic push — blocked: "Agent SQL cannot author HTTP cron jobs in a draft" and create_http_schedule is unavailable; toggle/server gate disabled, no credentials stored, enqueue-only trigger and manual drain ready
- [ ] Verify real GHL contact/opportunity delivery — requires a GHL Private Integration token and Location ID entered in Settings
