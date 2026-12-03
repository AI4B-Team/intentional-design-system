# Architecture Rules

- Keep workspace membership and permissions sourced from authenticated backend responses, never browser storage; retain verified rows in memory during transient refresh failures.
- Workspace loads use abortable requests, bounded waits, and backoff retries; failed requests must not be interpreted as missing membership.
- Background lead schedules and scraper-to-grader calls use the managed cron credential, and grading writes are bounded batches to avoid one request per lead.
- Communications view and channel controls use accessible icon-only design-system buttons with tooltips, preserving their filter callbacks.