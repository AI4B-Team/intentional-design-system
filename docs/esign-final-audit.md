# E-Sign Final Audit — December 8, 2026

## Decision

Core signing flows passed in this draft. **Not an unconditional production-ready signoff:** email delivery, hourly HTTP reminders, production storage provisioning, a post-publish signing check, and a draft security scan remain outstanding. The exact standalone frontend typecheck and production-build commands requested were not run because this environment prohibits manually running the project's builds/typechecks; automatic checks passed instead.

## Corrections made

- Migration **0010** fixes organization deletion: all seven envelope statuses can cascade when their organization is actually gone. Direct non-draft deletion remains forbidden, and audit events remain immutable except when their parent envelope is deleted by an allowed cascade. The browser-write guard also recognizes genuine parent deletion. Production data is unchanged until acceptance.
- Failed manual reminder delivery no longer updates the last-successful-reminder timestamp.
- Voiding conditionally updates only voidable statuses, preventing a concurrently completed envelope from being voided.
- SignaturePad follows a subsequently entered sender name without overwriting a customized signing name; two regression tests added.
- Fixed the upload prompt's stale 20 MB label to match the enforced 25 MB limit.
- All seven edge-function entry points were explicitly Deno-typechecked. Fixed the missing draft-input guard uncovered by that check.

## Commands and output tails

### Frontend typecheck — automatic, not the requested standalone invocation

Observed the environment's project-reference typecheck with exit code 0 and no diagnostics:

```text
status: done (exit code 0)
command: if oj typecheck --version ...; then
  oj typecheck -b --noEmit --incremental
else
  tsgo -b --noEmit --incremental
fi
```

`bunx tsgo --noEmit` and `npx tsc --noEmit -p tsconfig.app.json` were **not manually executed**. A zero-diagnostic project-reference check is stronger than the root config's empty `files` array alone, but it is not claimed as the exact requested command.

### Production build — automatic diagnostics only

```text
=== build 2026-12-08T06:06:06Z ===
build OK
```

`bunx vite build` was **not manually executed**. No standalone Vite production-build tail or bundle-size result is claimed. Run this explicit command in CI or an authorized deployment environment before release.

### Application tests — explicitly run

Command: `bunx vitest run --maxWorkers=2`

```text
✓ src/components/signatures/SignaturePad.test.tsx (2 tests) 146ms
Test Files  12 passed (12)
     Tests  47 passed (47)
  Duration  4.24s
```

### E-sign function tests — explicitly run

Command: `deno test --allow-env --allow-net --allow-read supabase/functions/esign-*/`

```text
submission rejects fields belonging to another recipient ... ok
date, name, email, and signature values are prepared deterministically ... ok
ok | 27 passed | 0 failed (550ms)
```

### All function entry-point types — explicitly run

Command: `deno check supabase/functions/esign-*/index.ts`

```text
Check supabase/functions/esign-complete/index.ts
Check supabase/functions/esign-decline/index.ts
Check supabase/functions/esign-manage/index.ts
Check supabase/functions/esign-reminders/index.ts
Check supabase/functions/esign-send/index.ts
Check supabase/functions/esign-signing-session/index.ts
Check supabase/functions/esign-submit/index.ts
```

Exit code 0; zero type errors.

### Lint — explicitly run

Command: `bunx eslint .`

```text
✖ 711 problems (0 errors, 711 warnings)
0 errors and 1 warning potentially fixable with the --fix option.
```

Existing project-wide warnings remain; no unrelated cleanup performed.

### Cascade regression — explicitly run

Command: `python3 supabase/tests/esign_integrity_test.py`

```text
PASS: draft direct deletion and append-only audit rules
PASS: sent direct deletion and append-only audit rules
PASS: in_progress direct deletion and append-only audit rules
PASS: completed direct deletion and append-only audit rules
PASS: declined direct deletion and append-only audit rules
PASS: voided direct deletion and append-only audit rules
PASS: expired direct deletion and append-only audit rules
PASS: organization deletion cascades all seven envelope states and removes dependent evidence
```

Uses loopback-only draft APIs and deletes its disposable organization. It is not a migration or seed.

## Live-flow pass/fail table

Fresh test-user session; real workspace, storage, APIs, PDFs, and logged-out recipient contexts. No mocked network responses.

| Check | Result | Evidence / limitation |
|---|---|---|
| Upload PDF → recipients → place fields → send | PASS | Actual sender UI; saved and read back |
| Upload lease/rental template → use template → save draft | PASS | Real private PDF and lease category |
| Configured template role/field reuse | PASS | Recipient placeholder and field restored; existing draft edit/save also passed |
| Multiple signers + CC | PASS | A, A2, sender, B, and CC |
| Custom sequential steps | PASS | A/A2 at step 1, sender at 4, B at 7 |
| Only first group receives links | PASS | Initial response only A/A2; sender/B pending, CC never issued a signing link |
| Out-of-turn session rejected | PASS | Future B token test returns 403; no public access out of turn |
| Sender chooses current recipient for Copy Fresh Link | PASS | Disabled until choice for multi-recipient group; selecting A2 returned only A2's rotated link |
| Logged-out public signing on phone | PASS | Real rendered PDF at 390×844, consent, guided signing, signature and initials capture, Finish |
| Signing root excludes authenticated App | PASS | No App module loaded on signing entry; noindex/referrer metadata present; token not printed by the audit |
| Open count and IP/UA logs | PASS | Two distinct-device opens counted; identical immediate reload debounced |
| Sender detail shows opens and detailed log | PASS | Expanded 2 Opens shows both device records |
| Step waits for all recipients in its group | PASS | Sender stayed pending until both A and A2 signed |
| Manual self-sign in middle | PASS | Sender Sign Now popup completed public flow; B released afterward |
| Auto-sign variant | PASS | Saved signature, initials, name, email/date applied; signed status, consent/IP/UA, auto_signed event checked |
| Decline | PASS | Public decline; sender sees reason and Declined; notification failure audited |
| Void | PASS | Sender void UI; public Request Voided; submit rejected |
| Complete + flatten + full open audit | PASS | All four signing recipients signed; every open event ID/IP/UA included in downloaded certificate |
| Signed PDF and certificate-only downloads | PASS | Sender buttons returned valid PDFs with 600-second signed URLs; signed PDF = original page + certificate pages |
| Completed dashboard | PASS | Completed badge and Signed PDF / Certificate buttons visible |
| Completion notifications to sender and all recipients including CC | PASS for attempts/fallback; NOT VERIFIED for delivery | Shared email helper recorded missing configuration; no delivered-email claim |
| process_due frequency and throttle | PASS for processing/fallback | Two-day due envelope attempted; not-yet-due skipped; second processing call throttled; failed delivery did not advance last successful timestamp |
| Expiry fallback | PASS | Expired status, sender-notice failure retry state, friendly Link Expired |
| Hourly HTTP email reminders | NOT READY | Managed secure scheduler provisioning still required |
| Ordinary App routes after lazy-root split | PASS for representative live checks | Dashboard, login, terms, privacy, signatures mounted after loading; all other route declarations remain unchanged, not individually exercised |
| Currently published /sign route | PARTIAL | Deep path serves HTTP 200 app HTML; newly built signing entry is not yet published, so functional post-publish verification is outstanding |
| Security scanner | BLOCKED | Tool explicitly refused: scans project, not isolated draft changes |

The live audit completed 19 grouped checks; additional draft editing and cascade checks passed separately.

## Mock/dead-control audit

- No mockRequests, generateMockAuditTrail, fabricated app.realelite.com signing URLs, or old listed legacy components/references remain in the signing paths.
- Remaining success toasts follow persisted operations or clipboard completion; email toasts depend on successful provider results.
- Actions tested include send, save/edit draft, signature settings, template upload/use/save, recipient-select link rotation, Sign Now, decline, void, and completed downloads.
- Current-group controls intentionally disable until an eligible recipient is selected; unavailable future features are absent rather than pretending success.

## Production checklist — must be completed before enabling live signing

1. **Accept the draft**, applying recorded migrations 0001–0010 in journal order. They contain no inserted example/test rows. Do not manually replay applied migrations: initial CREATE statements are not independently idempotent outside tracked migration history. Acceptance brings data-structure changes to the app automatically; none of this draft's data moves to the app.
2. **Create private `esign-documents` through the production Storage API** with `public=false`, file-size limit `26214400` bytes (25 MB), allowed MIME types `application/pdf` and `image/png`. Storage bucket mutations in migrations are prohibited by this platform; object policies are in the migrations. Do not alter the existing `signatures` bucket.
3. **Configure secrets**:
   - `RESEND_API_KEY`: valid Resend sending API key.
   - `ESIGN_FROM_EMAIL`: an approved sender address on your Resend-verified domain. No sender address has been selected or invented.
   - `PUBLIC_APP_URL=https://intentional-design-system.lovable.app` (or the final canonical custom-domain origin).
   - Managed `LOVABLE_CRON_SECRET` must be available to the reminder endpoint; scheduler must use its secure runtime reference, not a committed literal.
4. **Deploy all seven edge functions**, preserving JWT settings: send/manage authenticated; session/submit/decline public with token validation; complete internal with service authentication; reminders managed-credential authenticated in code.
5. **Provision one hourly managed HTTP job** (24 runs/day) using pg_cron + pg_net, POST to the production Supabase `/functions/v1/esign-reminders` endpoint with `Authorization: Bearer <runtime-managed-secret>`. Keep credentials in approved secure storage such as Vault. Verify a successful HTTP response and actual due delivery. Remove the SQL-only `esign-expirations-hourly` job only after the HTTP replacement is verified. Page-load fallback otherwise runs only when someone opens Signatures.
6. **Publish the frontend**, then open a real `/sign/<token>` link in a logged-out browser and verify the final published flow. Hosting SPA fallback is already confirmed: `/sign/invalid-audit-link`, `/apps/signatures`, and `/terms` all return HTTP 200 app HTML. No `_redirects` file is required. Do not interpret that HTML response as proof the unmerged signing code is already live.
7. **Run the exact release checks in CI/deployment**: explicit frontend typecheck, `bunx vite build`, application tests, e-sign Deno tests/check, and a production security scan after migration/deployment. No draft-clean scanner claim is made.
8. **Verify real email delivery** for initial signing group, next step, decline/void, completed sender/CC copies, and a due hourly reminder. Recipient completed-copy links are private seven-day signed URLs; sender/session downloads are ten-minute signed URLs.

## Scope and data safety

Only e-signature changes made. Test records are confined to this draft; none were added to a migration or db/seed.sql. This request did not merge, publish, provision production storage, or send real emails.