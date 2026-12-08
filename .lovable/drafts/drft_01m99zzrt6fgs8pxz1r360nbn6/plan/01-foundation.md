# Phase 1: E-Signature Backend Foundation

Build the persistent, multi-tenant signing backend while leaving the existing Digital Signatures UI and unrelated features unchanged.

## Data and access

- Add `esign_templates`, `esign_envelopes`, `esign_recipients`, `esign_fields`, and append-only `esign_events`, with the requested statuses, timestamps, field coordinates, property reference, indexes, and SHA-256-only recipient tokens.
- Apply the existing active `organization_members` RLS pattern to every table. No anonymous table access; public recipients interact only through token-validated edge functions.
- Link envelopes to `properties.id`, matching the existing DealPicker.
- Create the private `esign-documents` bucket and organization-prefix storage policies. All document access uses short-lived signed URLs.

## Signing services

- Add authenticated `esign-send` and `esign-manage` functions with active-workspace authorization and input validation.
- Add public token-based `esign-signing-session`, `esign-submit`, and `esign-decline` functions. Validate expiration, envelope state, sequential turn, required fields, consent, and bounded PNG uploads.
- Add internal `esign-complete` using pdf-lib to flatten text/checkbox/date/signature fields onto the original PDF and append a certificate containing document hashes, recipient evidence, and the full audit log.
- Centralize token generation/hashing, signing-session resolution, audit events, CORS/JSON responses, and Resend delivery in shared helpers.
- If email is unavailable, return `email_not_configured` plus copyable signing links and record `email_failed`; never report a successful email send.

## Scheduling

Add `esign-reminders` for due reminders and expiration, authenticated with the existing managed cron credential. Schedule it hourly (24 runs per day), using the project's existing scheduler infrastructure.
