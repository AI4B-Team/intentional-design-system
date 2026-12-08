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
