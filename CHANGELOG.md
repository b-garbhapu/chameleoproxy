# Changelog

Notable changes are recorded here. Versions use `MAJOR.MINOR.PATCH`; the root,
server, and UI packages share a version. Entries marked unreleased describe
work in progress, not a published release.

## 1.1.0

### Mobile setup and PAC

- Persist the proxy CA certificate and private key across server restarts, with
  an optional `CA_PATH` setting. Download the public certificate from
  `GET /api/ca.crt`.
- Generate PAC responses using the server address reached by the client, with
  an Android emulator target using `10.0.2.2`.
- Add a Mobile Setup dialog with LAN interface selection, QR codes and copy
  controls for the certificate, proxy address, and PAC URL, plus Android
  emulator values.
- Add Android and iOS setup guidance, Windows trusted-network troubleshooting,
  and reminders to restore proxy settings and remove the CA after testing.

### Traffic and console

- Record the matched rule type and display accurate labels for mocks,
  modifications, redirects, timeouts, fixed delays, and variable delays.
- Add traffic filters for matched rules, rule actions, and HTTP methods, plus a
  reset control. Distinguish unchanged modified responses.
- Expand traffic search to include request and response headers, query
  parameters, rule types, and bodies. Add console filters for specific rule types.
- Make the traffic Delete button confirm and delete all stored traffic logs,
  including entries hidden by filters, and synchronize open dashboards without
  deleting groups, rules, intercept URLs, or console logs.
- Increase the default recent-traffic limit from 100 to 300. Keep live traffic
  updates over WebSocket instead of periodic polling; enable manual Fetch only
  when the WebSocket is disconnected.
- Apply `CONSOLE_LOG_BUFFER` consistently to server and dashboard console entries,
  and load `.env` before the server reads its settings.

### Other improvements

- Fix compiled server startup by adding `.js` extensions to nested imports.
- Reload configured environment values when restarting PM2 services. Restart
  services after changing `.env` values.
- Rename **Connect to PAC** to **Launch Proxy Browser**, improve its appearance,
  and clarify that the isolated Chrome session disables certificate checks.
- Improve native dropdown contrast in dark mode, and refresh the GitHub Pages
  logo, dashboard screenshot, mobile feature description, and setup guidance.
- Add tests for persistent certificates, PAC targets, traffic deletion and
  filtering, rule-type reporting, and console buffering.
- Remove the broken `npm run deploy` script, which referenced a missing file.

### Upgrade notes

- PAC responses are generated on demand from enabled Intercept URLs. The server
  no longer updates an on-disk `proxy.pac`; migrate any external clients that
  read that file to `/api/pac`. Intercept URL API success messages have also
  changed.
- A new persistent CA is created on first startup. Devices that need HTTPS
  interception must install and trust it. Protect its private key, and use a
  stable `CA_PATH` if the server is started from different working directories.
- Existing traffic databases are migrated to add `rule_type`. Older entries
  without that value cannot reliably distinguish every rule type.
- Starting or restarting the server deletes stored traffic logs. Groups, rules,
  and intercept URLs remain intact.
- Node.js 22 or later is required by the locked `better-sqlite3` dependency.
- The API and proxy have no authentication. Use them only on trusted networks
  and inspect only traffic you have permission to access.

## 1.0.0

Initial tagged baseline: HTTP/HTTPS interception, group-based rules for
mocking, modification, delays, timeouts and redirects, traffic inspection,
console logs, PAC-based Chrome launch, and rule import/export.
