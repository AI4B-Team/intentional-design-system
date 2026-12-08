# Appointments Draft Verification

Verified December 8, 2026, using an isolated signed-in test user and real draft records. No existing rows were deleted, and no production records were changed.

## Results

| Check | Result |
| --- | --- |
| Create, edit, reschedule, and read back saved records | PASS |
| Cancel without deletion | PASS |
| Complete with required outcome; no-show status | PASS |
| Searchable property/contact links and both deep links | PASS |
| Contact-only appointment | PASS |
| Property overview, Appointments tab, contact overview | PASS |
| Calendar reads shared records; create from Calendar; shared edit/reschedule | PASS |
| Upcoming/today/past/cancelled/all, search, type, week/list | PASS |
| Real counts; 50% no-show rate for one complete / one no-show | PASS |
| Loading, empty, failed request, retry recovery | PASS |
| Other-org reads/creates/updates blocked; workspace transfer and foreign contact links rejected | PASS |
| Required outcome enforced in backend | PASS |
| Assigned-user notification stored; repeat reminder RPC creates no duplicate; foreign-org RPC blocked | PASS |
| 390px mobile list: no page overflow | PASS |
| Full Vitest suite | PASS — 62 tests, 14 files |
| New appointment module lint | PASS — no warnings/errors |
| Full repository lint | PASS — 0 errors; 713 existing warnings |
| Frontend typecheck/compilation | PASS — environment-managed checks report build OK |
| Real external GHL delivery | NOT VERIFIED — draft has no active GHL connection (HTTP 400) |

## Reminders

In-app only: optional 1-hour or 24-hour window. The shared hook checks on load and every minute while Appointments, Calendar, or linked-record appointment sections are open. An atomic backend operation creates an actual notification for the assigned user (creator if unassigned), then records its timestamp; concurrent/repeated checks cannot duplicate it. Rescheduling, changing reminder window, or changing assignee resets the reminder state. Cancelled, completed, no-show, and elapsed appointments do not generate reminders.

RESEND_API_KEY is not configured. TWILIO_API_KEY exists, but the existing SMS sender requires TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, and TWILIO_PHONE_NUMBER, which are not configured. There is no working configured SMS sender to schedule. No real email/SMS was sent, no external reminder cron was created, and the UI states that external reminders need configuration.

## Compatibility and Scope

Existing Calendar/GHL columns are preserved. New fields are additive; property_id is nullable to support contact-only scheduling. Appointment RLS now uses is_org_member(organization_id), without legacy user-only policies. Existing null workspace rows are backfilled from their property, then from creator membership; unresolved rows are retained but remain inaccessible rather than being assigned to an unrelated workspace.

GHL's sync_appointment request/action and property-linked payload remain compatible. A null-property guard returns a clear error for standalone appointments; linked appointments show Sync To GHL only when the property has a GHL contact. No fake sync-success messages were added. Actual GHL delivery requires an active connection and was not exercised.

Unrelated Calendar sample events remain unchanged; the Appointments page and property appointment tab contain no hardcoded sample appointments. Draft UI test records remain in this draft only. Generated draft example data and passwords were not copied into the repository.

Accepting this draft applies the appointment structure/access changes and workspace backfill to the app; it does not transfer this draft's test records.
