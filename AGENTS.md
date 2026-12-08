# Architecture Rules

- Keep workspace membership and permissions sourced from authenticated backend responses, never browser storage; retain verified rows in memory during transient refresh failures.
- Workspace loads use abortable requests, bounded waits, and backoff retries; failed requests must not be interpreted as missing membership.
- Background lead schedules and scraper-to-grader calls use the managed cron credential, and grading writes are bounded batches to avoid one request per lead.
- Communications view and channel controls use accessible icon-only design-system buttons with tooltips, preserving their filter callbacks.
- Sign-in actions must bound UI waiting and release pending controls on rejection or timeout; session events remain authoritative for late successful sign-ins.
- E-signature recipient access uses SHA-256-hashed tokens through edge functions, private org-prefixed storage, and append-only audit events so raw signing credentials and documents are never publicly exposed.
- Public signing loads through a separate lazy entry without auth providers or telemetry, keeping recipient tokens out of app-shell monitoring.
- Terminal e-signature token hashes remain solely for friendly closed-state responses; envelope status and routing checks always reject further access or signing.
- Recipient views are counted atomically in PostgreSQL, debouncing only same-IP/device reloads within 30 seconds.

- Signing evidence is committed atomically by a service-only operation; browser writes are draft-only and never expose token hashes, preventing forged or repeated signatures.
- E-sign reminder cron and page-load fallback share a per-organization 15-minute processing lease; expired sender notices remain pending until delivery succeeds.
- Completed PDFs normalize page crop boxes and rotation before flattening fractional fields so sender placement matches the rendered document.
- E-sign deletion guards allow only draft deletion or nested cascades after the parent organization/envelope is actually gone, so workspace deletion works without weakening direct record integrity.

- Documents files live in the private `org-documents` bucket under `<org_id>/<uuid>/<name>`; access is only via 5-minute signed URLs so files never become public links.
- Document folders are DB rows; Properties, Proof Of Funds and Signed Contracts are virtual views (property folders are created lazily by RPC, signed contracts stream through esign-manage) to avoid copying files.
- Folder deletion goes through `document_delete_folder`, and FKs from files/sub-folders are RESTRICT, so a delete can never silently drop files.
- File deletion removes the storage object before the row so no row points at a missing file.
- Appointments, Calendar, and linked records share useAppointments queries and validated saves; workspace membership and same-workspace link checks are enforced in the database to prevent cross-workspace scheduling.
- Appointment reminders use an atomic assigned-user notification operation and record actual delivery; external channels stay disabled until a working sender is configured.
- Integration appointment writes share a property-based workspace fallback for legacy connections; Calendar retains canonical source references to suppress duplicate appointments, and readers use nullable property/contact links.
- Communications, dialer and contacts read only org-scoped database rows with honest empty states; features without a real backend are disabled with a "Coming soon" tooltip, never simulated.
- Email/SMS use `comms-send` to verify user/workspace and record provider results in inbox messages and activity; unconfigured attempts await an activity write before returning `not_configured`, keeping attempts traceable without claiming delivery.
- Scheduled callbacks are `calls` rows (status `scheduled`, follow_up_* fields, `follow_up_completed_at` when done) so the dialer and Calendar share one source; call stats exclude scheduled rows.
- Queue totals are recomputed from queue contacts in the client after adds/removes/skips, because the stats database function is not executable by signed-in users.
- Deal tools (Marketplace, Buyers, Market Analyzer, Offers, Title) show only stored rows or provider results; unknown values render "—" and unsupported actions use `ComingSoon`, so nothing presents invented numbers as real.
- Marketplace listings are org-scoped `dispo_deals` (active/under_contract/sold) via `useMarketplaceDeals`; ARV and buyer matches are computed only from real comps and buy boxes in `src/lib/dealMatching.ts`.
- POF and title report files reuse the private `org-documents` bucket with `<org_id>/<uuid>/<name>` paths and 5-minute signed links; offer sends record `offer_deliveries` and go through `comms-send`.
- The default POF is the valid proof_of_funds row with the latest updated_at ("Set default" touches updated_at), avoiding a schema change for a default flag.
- Offer wizard presets are offer_templates rows with terms.wizard_config, replacing browser storage so templates persist per workspace.
- Negotiation "best time to call" derives only from the property's answered calls (min 3), otherwise shows "Not enough data yet".
- Marketplace area Deep Scan stays behind SCAN_ENABLED=false (generated sample properties) until a real property data source exists.

- GHL connections are organization-scoped safe metadata; tokens are service-only and connection writes use authenticated owner/admin edge actions, preventing browser credential exposure.
- GHL pushes claim bounded org-scoped queue batches and reserve shared per-location request slots; enqueue-only lead triggers must preserve inserts on failure, and auto-push stays disabled until a secure managed scheduler is provisioned.
- GHL bulk enqueue skips existing pending jobs; clients chunk selections at the edge limit and aggregate batch results, while implicit push-all requires a fresh workspace count and explicit confirmation to avoid accidental mass pushes.
