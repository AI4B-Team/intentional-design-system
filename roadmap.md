# Roadmap

- [x] Investigate stuck sign-in: verify account dashboard access after Cloud recovery; bound waiting and restore retry on errors
- [x] Reduce backend load: slow dashboard auto-refresh (30s → 2 min, 1 min → 5 min)
- [x] Stop the workspace check re-running (and dimming the page) on every sign-in token refresh
- [x] Bound workspace loading with a timeout, backoff retry, and connection-trouble notice; retain verified rows in memory only
- [ ] Verify restored lead-job schedules and fresh scores — blocked while Lovable Cloud is restarting
- [ ] Only wake the scheduled-calls job while calls remain pending — blocked while Lovable Cloud is restarting; existing timing unchanged
- [x] Top menu buttons (Communications page): icons only, labels moved to tooltips; verified controls at desktop and phone sizes
- [ ] Verify signed-in Transactions and Communications pages with real data — blocked by backend unavailability
