# Phase 4 Verification

## Implemented

- Migrations 0006–0009 protect signing evidence, remove authenticated audit writes and excess privileges, hide token hashes using column grants, constrain member writes to drafts, and protect terminal documents from storage overwrite/deletion.
- Authenticated draft field values are limited to the envelope creator's sender fields; recipient evidence and envelope lifecycle metadata remain service-only.
- Direct audit mutation is forbidden. Removing a draft may cascade its draft-only history; sent/terminal envelope deletion is forbidden for all roles.
- Private storage write checks recognize envelope original PDFs, templates, and the current user's saved signatures. Non-draft originals and service-owned signature/completion files cannot be overwritten or deleted by members.
- Authenticated `process_due` validates active membership and shares the per-org atomic 15-minute lease with the scheduled endpoint. It paginates, respects reminder intervals/current routing groups, stops terminal reminders, and retries undelivered expiry notices.
- Signer completion sends the creator a short notice through the shared helper. Completion continues to notify the creator and every recipient/CC using seven-day signed links. Missing configuration produces `email_not_configured` and `email_failed` audit events.
- Submission uploads to unique immutable image paths, then commits values, consent, recipient status, and signature events atomically, conditioned on matching token hash and sent/viewed status. Concurrent submissions yield one success and one 409.
- View and decline operations use locked service-only operations to avoid reopening signed/closed records.
- Sending verifies PDF magic bytes, parses the document, checks actual page count, and limits PDFs to 25 MB / 200 pages and envelopes to 20 recipients including CC/sender.
- Completion normalizes crop boxes and 0/90/180/270-degree page rotations before applying fields to mixed-size pages.
- Frontend recipient queries explicitly omit token hashes; draft editing, My Signature, and template saving retain their existing experience.

## Verified in this draft

- Signed-in UI: upload PDF → add recipient → place signature field → save draft → read back list.
- Existing draft editing and saving, My Signature draw/save, template creation from a signed envelope and lease-template list readback, draft-only deletion.
- Logged-out signing page loads the real PDF and field overlay.
- Browser attempts to read token hashes, forge draft recipient evidence/status/non-sender field values/audit entries, edit sent envelopes/recipients/fields, and overwrite sent PDFs were rejected or affected zero rows.
- Concurrent submissions: one 200, one 409; one signed event; completed envelope readback and dashboard Completed state.
- Separate signed PDF and certificate downloads: valid PDFs; completed file has two pages, certificate-only file one page; open count/view audit included.
- Sender signer-completion and envelope-completion missing-email flags/events verified; no real email delivery claimed.
- Repeated org processing is throttled; the scheduled endpoint rejects an invalid managed credential with 401.
- Application Vitest: 45 passed across 11 files.
- E-signature Deno tests: 27 passed, including limits, reminder timing/terminal states, routing, image/field validation, rotation, and certificates.
- Lint: zero errors, 711 warnings (project-wide warnings remain; no unrelated cleanup).
- Automatic preview compiler/build logs: `build OK` after the final changes. Standalone project typecheck and `vite build` were not manually run because this environment manages these checks; no separate production-build result is claimed.
- Security scan attempted: refused because it scans the app rather than the isolated draft. Therefore no draft-wide scanner-clean claim or finding management is possible in this session.

## Production safety and remaining prerequisites

- Production read-only checks confirmed no `esign_%` tables and an existing private `signatures` bucket. It was not altered.
- Migrations 0001–0009 contain structure, access rules, and service routines, not inserted example/test rows. There is no committed `db/seed.sql`. Draft test records remain only in this draft and do not move on acceptance.
- The migration chain is suitable for first application to the confirmed production baseline and tracked by the Drizzle journal. The CREATE statements are not independently rerunnable/idempotent outside that journal; do not manually replay applied files.
- `esign-documents` exists privately in this draft with a 25 MB limit and PDF/PNG MIME restrictions. It does NOT exist in production. Bucket creation is not in a migration: the platform explicitly rejects bucket mutations in migrations and requires the Storage tool/API. A production-authorized deployment must create this private bucket before enabling the live signing flow. The migrations carry its object access policies. Do not alter `signatures`.
- Hourly managed HTTP scheduling was retried. The managed credential exists, but the local database role refused secure Vault provisioning; the command catalog exposes no managed scheduler/provisioning operation and no `approval_required` action was returned. No approval card can grant a database role privilege here. No broken or unauthenticated HTTP job was created.
- Existing hourly SQL expiration remains active (24 checks/day). Actual scheduled email reminders still require an authorized deployment session to store the managed credential securely and configure one hourly `pg_net` invocation; verify its response, then replace the SQL-only expiration job. Maximum scheduling delay is one hour. The page-load fallback works without cron, but only runs when someone opens the Signatures page.
- Email delivery requires `RESEND_API_KEY` and `ESIGN_FROM_EMAIL` (a sender address on a Resend-verified domain); scheduled signing links also require `PUBLIC_APP_URL` set to the app origin. These are currently absent. No email address or API key was invented.
- Acceptance applies recorded changes to the app's data structure automatically; this draft's test/example data is never copied.
