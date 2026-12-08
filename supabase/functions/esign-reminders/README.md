# Hourly reminders deployment requirement

The endpoint authenticates with the project's managed `LOVABLE_CRON_SECRET` via
`Authorization: Bearer ...`. It sends reminders only to the current routing group,
keeps the last successful reminder timestamp, and expires overdue envelopes.
Missing email or public-URL configuration records `email_failed` without rotating
usable signing links or pretending delivery succeeded.

Required delivery settings:
- `RESEND_API_KEY`
- `ESIGN_FROM_EMAIL`: an address on a domain verified with Resend
- `PUBLIC_APP_URL`: the published app origin (not the Supabase origin)

Hourly HTTP scheduling remains blocked in this draft: the secure credential
provisioning operation was refused with `Agent access to secrets is not allowed`.
`pg_cron` and `pg_net` are installed, but this session exposes no managed HTTP
schedule creation operation. No credential was embedded in source or a migration,
and no broken unauthenticated HTTP job was added. The existing hourly SQL-only
expiration job remains enabled.

An authorized project owner must enable secure secret provisioning or create the
hourly managed schedule in a privileged deployment session. Store the managed cron
credential in a server-side secret store such as Vault, then configure `pg_cron`
to invoke `pg_net.http_post` against `/functions/v1/esign-reminders`, resolving the
Bearer credential at runtime from that store. Use a single hourly job (24 runs/day,
up to one hour of reminder delay) and remove `esign-expirations-hourly` once the
HTTP job is verified, since the HTTP endpoint handles expiration too. Do not copy
literal credentials into committed SQL. Credential rotation must update the
runtime secret reference, matching the managed cron credential used by the edge
function.

## Phase 4 fallback and deployment check

`esign-manage` action `process_due` authenticates active workspace membership and
shares `processOrgDue` with this endpoint. A service-only processing lease limits
both paths together to one pass per workspace per 15 minutes. The Signatures page
calls it quietly on mount. It delivers only the current routing step, honors the
configured day interval, and retries undelivered expiry notices. No background
work happens after the page is closed without the hourly HTTP schedule.

The Phase 4 retry found the managed credential but database permissions refused
Vault provisioning. The command catalog has no managed scheduling/provisioning
operation or approval-required grant. Do not create a nonfunctional HTTP job.
An authorized deployment session must provision the encrypted cron credential,
configure one hourly pg_net request with that runtime reference, test its 200
response, then replace the SQL-only expiration job. The sender must also configure
RESEND_API_KEY, ESIGN_FROM_EMAIL, and PUBLIC_APP_URL.

Storage buckets must be created using the Storage tool/API, not SQL migrations
(the platform rejects bucket mutations in migrations). Before accepting/deploying,
create private esign-documents with application/pdf,image/png and a 25MB limit in
production. Do not change the existing signatures bucket. The Drizzle migrations
carry the object access policies, not the bucket itself.
