# Configuration and Verification

## Email configuration

Use the project's existing Resend route through one shared helper. The current project does not have `RESEND_API_KEY` configured.

- Required for delivery: `RESEND_API_KEY` in Project Settings → Secrets.
- Required for production sender identity: a verified Resend sender address in `ESIGN_FROM_EMAIL`, for example `Real Elite <signatures@your-verified-domain.com>`.
- Optional canonical link base: `PUBLIC_APP_URL`; otherwise use the request origin.
- Without email configuration, sending still persists the envelope and returns copyable signing URLs with an explicit email warning.

## Checks

- Regenerate Supabase types through the migration workflow and verify the new schema/policies and private bucket.
- Add focused tests for token hashing, routing order, required-field validation, coordinate conversion, PNG limits, and email-not-configured behavior.
- Run edge-function tests, the frontend test suite, and typecheck; deploy the new functions and exercise authenticated and public error paths.
- Test PDF completion with a generated sample document in this draft only, without altering existing data.
- Report deployment, scheduler, email configuration, test results, and any unverified live-delivery steps precisely.

Phase 2 will replace mock UI data and wire the existing screens to these APIs; this phase adds no visual redesign.
