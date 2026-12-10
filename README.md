# ChameleoProxy

> *Your favorite API shapeshifter.*

**ChameleoProxy** is an adaptive local HTTP/HTTPS MITM proxy and API mocking/mutation workbench. It lets you intercept browser or app traffic via a generated PAC file, mock responses, patch upstream payloads on the fly, inject delays/timeouts, and inspect live traffic and server logs in real time.

It is organized into two main applications:
* **Server (`apps/server`)** — Runs two services in a single Node.js process:
  * **ChameleoAPI** (`:3456`) — Express REST + WebSocket (`/ws`) backend backed by SQLite (`better-sqlite3`).
  * **ChameleoProxyEngine** (`:3457`) — `mockttp`-based HTTP/HTTPS MITM proxy that evaluates rules and records traffic.
* **UI (`apps/ui`)** — Runs the frontend:
  * **ChameleoDashboard** (`:3000`) — React + TypeScript split-pane web UI with Monaco Editor diffing.

---

## Key Features

* **Group-Based Rule Management:** Organize rules into color-coded groups (`groups` + `rules`), toggle groups or individual rules on/off inline, and export/import setups as JSON.
* **6 Rule Modes:**
  * `mock` — Return custom status codes, headers, and JSON/XML/HTML/text bodies with dynamic tokens (`{{uuid}}`, `{{date.*}}`, `{{request.*}}`, `{{response.*}}`).
  * `modify` — Forward requests upstream and patch responses using **JSONPath**, **XPath**, free-text find/replace, **response header modifications** (`set`/`append`/`delete`), or status overrides.
  * `delay` / `variable_delay` — Add fixed or random jittered latency (`delayMinMs`–`delayMaxMs`).
  * `timeout` — Simulate gateway timeouts (`504` or custom status).
  * `redirect` — Return `301`/`302`/custom redirects with dynamic target URLs.
* **Request & Post-Upstream Response Matching:**
  * **Request Criteria:** HTTP method, wildcard intercept URL, request headers, query params, raw query strings, request body (`raw`, `body.json`, `body.xml`, `graphql.operation`), and GraphQL (`operationType`, `operationName`, `query`, `variables`).
  * **Response Criteria (Optional):** Match on upstream `status` (`==`, `!=`, `>=`, `<=`, `range`, `in`), `responseHeaders`, and `responseBodyMatchers` (`raw`, `body.json`, `body.xml`). When any response criterion is set, ChameleoProxyEngine forwards upstream first and applies the rule only if the response matches.
* **Traffic Inspector & Diff Viewer:** Inspect request/response headers, query params, and formatted payloads in Monaco Editor (`Request`, `Response`, `Diff`), filter by matched rule, action, and HTTP method, search URLs, headers, query parameters, rule names, and full bodies in SQLite, download large bodies, or click **+ Create Rule** directly from a captured request.
* **Live Console Log Drawer:** Streams real-time server `console.*` and `[API]` logs over `/ws`, grouped by `requestId` (with system/startup logs inline), filterable by level, source, matched/unmatched proxy rules, and rule type.
  Traffic logs retain the matched `rule_type` at capture time; the existing `action_taken` field remains a broad compatibility category. Older logs without a saved rule type cannot distinguish redirects or timeouts from mocks.
* **PAC Routing & One-Click Chrome Launch:** Dynamically generates `/api/pac` from enabled Intercept URLs and launches an isolated Google Chrome session wired to ChameleoProxy via **Launch Proxy Browser**.
* **Mobile Setup:** Download a persistent HTTPS CA and scan QR codes for the certificate, proxy address, and LAN-aware PAC URL.

---

## Versioning and releases

The root, server, and UI packages share a `MAJOR.MINOR.PATCH` version.
See [CHANGELOG.md](CHANGELOG.md) for release notes and upgrade guidance.
Unreleased entries are not published releases.

For each release, update the package versions and lockfile together, update
the changelog, run the relevant builds and tests, then commit the release and
create an annotated `vMAJOR.MINOR.PATCH` Git tag on that commit. Publish the
tag and release notes only when ready. Changes that break supported usage require
a major version; review the migration from the on-disk PAC snapshot before
releasing the planned 1.1.0.

---

## Project Structure

```text
chameleoproxy/
├── apps/
│   ├── server/                         # ChameleoAPI + ChameleoProxyEngine backend
│   │   ├── package.json                # @chameleoproxy/server
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts                # Entry point: loads .env, initializes console logger, DB, Express, WS, and proxy
│   │       ├── load-env.ts             # Load environment settings before server modules
│   │       ├── app.ts                  # mockttp MITM proxy, rule matching, token resolution, JSONPath/XPath mutations
│   │       ├── routes/
│   │       │   └── index.ts            # REST API routes, including PAC, CA download, mobile setup, rules, and logs
│   │       ├── services/
│   │       │   ├── ca.ts               # Persistent proxy CA certificate and private key
│   │       │   ├── database.ts         # better-sqlite3 connection, schema, CRUD, log trimming & pruning
│   │       │   ├── console-logger.ts   # console.* interceptor, AsyncLocalStorage request correlation, ring buffer
│   │       │   ├── health.ts           # Tracks proxy/DB health and notifies WebSocket listeners
│   │       │   ├── network.ts          # LAN interface discovery and PAC proxy host selection
│   │       │   ├── pac-generator.ts    # Generates FindProxyForURL(url, host) PAC scripts
│   │       │   └── websocket.ts        # /ws server: pushes traffic init/log, console_init/console_log, and health events
│   │       ├── scripts/
│   │       │   └── init-db.ts          # Standalone DB initializer (npm run db:init)
│   │       └── __tests__/              # Server, PAC, CA, matching, and proxy integration tests
│   └── ui/                             # ChameleoDashboard React frontend
│       ├── index.html
│       ├── package.json                # @chameleoproxy/ui
│       ├── vite.config.ts              # Vite dev server & /api, /health, /ws proxy config
│       └── src/
│           ├── App.tsx                 # Root app shell
│           ├── main.tsx                # React entry + ErrorBoundary
│           ├── styles/globals.css      # Theme variables, scrollbars, base button/card/badge styles
│           ├── utils/helpers.ts        # Shared parseJsonSafe and getRuleTypeColor helpers
│           └── components/Layout/
│               ├── Layout.tsx          # Top-level state, WebSocket reconnect/backoff, API calls, workspace layout
│               ├── Header.tsx          # Service status, PAC preview, Mobile Setup, and view toggles
│               ├── MobileSetup.tsx     # Mobile and Android emulator setup, QR codes, and guidance
│               ├── ChameleoLogo.tsx    # Dashboard logo
│               ├── ResizableGridLayout.tsx # 3-pane split layout, GroupRulesView, RuleDetailView, WelcomeView, InterceptUrlsView
│               ├── ResizablePanel.tsx  # Fixed-header scrollable panel + drag ResizeHandle
│               ├── CollapsibleGroup.tsx# Left-panel collapsible group & rule items with inline toggles
│               ├── GroupRuleForms.tsx  # Group & Rule create/edit forms (Matching Criteria & Response tabs)
│               ├── NetworkTrafficPanel.tsx # Live traffic, action/method filters, and SQLite search
│               ├── RequestResponseViewer.tsx # Center-panel Request/Response/Diff Monaco inspector
│               ├── ConsoleLogPanel.tsx # Live server/proxy console logs and rule-type filters
│               ├── ruleActions.ts      # Shared rule action labels and badge colors
│               └── ToggleSwitch.tsx    # Accessible pill toggle switch
├── docs/                               # GitHub Pages site, dashboard image, and logo
├── scripts/
│   ├── add-js-extensions.js            # Appends .js extensions to ESM relative imports in apps/server/dist
│   ├── pm2-helper.cjs                  # Shared PM2 CLI helper
│   ├── pm2-start.cjs                   # Start server & UI via PM2
│   ├── pm2-stop.cjs                    # Stop PM2 processes
│   ├── pm2-restart.cjs                 # Restart PM2 processes
│   └── pm2-status.cjs                  # Show PM2 process status
├── .env.example                        # Sample environment configuration
├── CHANGELOG.md                        # Release notes and upgrade guidance
├── ecosystem.config.cjs                # PM2 process definitions (server + ui)
├── package-lock.json                   # Locked workspace dependencies
├── package.json                        # Monorepo root scripts & workspaces
├── PM2_SETUP.md                        # PM2 setup notes
├── PM2_USAGE.md                        # PM2 command reference
├── tsconfig.base.json                  # Shared TypeScript compiler options
└── turbo.json                          # Turborepo task pipeline
```

---

## Getting Started

The static project website lives in `docs/`. To publish it with GitHub Pages, select **Settings → Pages → Deploy from a branch**, then choose the default branch and the `/docs` folder. GitHub Pages hosts the landing page only; the dashboard and proxy still run locally.

### Prerequisites
* **Node.js** >= 22 (required by the locked `better-sqlite3` dependency)
* **npm** >= 10
* **Google Chrome** (optional, required for the one-click **Launch Proxy Browser** launcher)

### Installation & Build
```bash
npm install
cp .env.example .env
npm run build
```

### Running Tests
```bash
npm run test --workspace=@chameleoproxy/server
```

### Running in Development
Start both ChameleoAPI/ChameleoProxyEngine and ChameleoDashboard via Turborepo:
```bash
npm run dev
```
Or manage them in the background with **PM2**:
```bash
npm run pm2:start
npm run pm2:status
```

### Default Ports & Environment Variables (`.env`)
| Variable | Default | Description |
| :--- | :--- | :--- |
| `UI_PORT` | `3000` | ChameleoDashboard Vite UI port |
| `PORT` | `3456` | ChameleoAPI HTTP & WebSocket (`/ws`) port |
| `PROXY_PORT` | `3457` | ChameleoProxyEngine HTTP/HTTPS MITM proxy port |
| `CA_PATH` | `.chameleoproxy/ca.json` under the server working directory | Persistent CA certificate and private key file |
| `DB_PATH` | `chameleoproxy.db` under the server working directory | SQLite database file path |
| `LOG_LIMIT` | `300` | Maximum recent traffic logs displayed and loaded on connect |
| `LOG_PREVIEW_CHARS` | `4000` | Max body preview length in list/WS payloads (full body fetched via `/api/logs/detail/:id`) |
| `DB_PRUNE_THRESHOLD` | `3000` | Row count threshold before pruning old `logs` |
| `DB_PRUNE_COUNT` | `2000` | Number of oldest `logs` rows pruned when threshold is exceeded |
| `CONSOLE_LOG_BUFFER` | `500` | Maximum recent console entries retained by the server and dashboard |

Restart the UI and server after changing `.env`; process environment variables
take precedence. `npm run pm2:restart` reloads the PM2 configuration, but
restarting the server also deletes stored traffic logs.

The server's default database is typically `apps/server/chameleoproxy.db` when
started through the workspace or PM2. `npm run db:init` from the repository root
instead defaults to `chameleoproxy.db` in the root and does not load `.env`;
set `DB_PATH` in the process environment to initialize a specific database.
Use a stable absolute `DB_PATH` when starting from different directories.

---

## Using ChameleoDashboard

1. **Add Intercept URLs:** Click **📡 Intercept URLs** in the header and add wildcard patterns (e.g. `https://api.example.com/*`). Only matching URLs are routed through ChameleoProxyEngine by the PAC file.
2. **Launch Chrome with PAC:** Click **Launch Proxy Browser** in the center of the header. This launches an isolated Chrome instance with `--proxy-pac-url=http://127.0.0.1:3456/api/pac`, `--ignore-certificate-errors`, and `--allow-insecure-localhost`.
   * Certificate validation is disabled for HTTPS sites in that Chrome session. Use it only for trusted testing and close it when finished.
   * Hover over **PAC Service** in the header at any time to inspect or copy the live PAC script.
3. **Create Groups & Rules:** Use `+` in **Groups & Rules** to organize rules. Toggle groups or rules on/off directly from the left or center panels without entering edit mode.
   * Disabled groups skip all rules inside them during matching (and visually dim in the UI without altering individual rule toggle states).
   * Groups containing rules cannot be deleted until their rules are removed (`409 Conflict` / UI guard).
4. **Inspect Traffic & Create Rules from Logs:** Click any request in **Network Traffic** to view headers, body, and diffs, or click **+ Create Rule** to prefill a new mock rule from that captured exchange.
   * Traffic updates live over WebSocket. If it disconnects, **Fetch** becomes available to reload the latest 300 stored logs (or the configured limit).
   * **Delete** asks for confirmation, then deletes all stored traffic logs from SQLite, including entries hidden by filters. Groups, rules, and Intercept URLs are not deleted. New traffic continues to be captured. Server startup also clears stored traffic logs.
5. **Export & Import:** Use **⬇** / **⬆** in **Groups & Rules** (or **⬇ Export** inside a group view) to back up or share rules as JSON.

### Mobile setup

Open **Mobile Setup**, select the network interface reachable from the phone, and scan the certificate QR to download the CA. Install and explicitly trust it using the device's certificate settings. Configure Wi-Fi using either the PAC URL (only enabled Intercept URLs are routed to the proxy) or the proxy host and port (proxy-aware traffic is sent to the proxy unless bypassed). Some apps ignore Wi-Fi proxy settings. The proxy-address QR contains plain `host:port` text for manual entry, not an automatic Wi-Fi configuration.

The device and server must be reachable on the same network, and the firewall must allow the API and proxy ports. If a phone cannot reach a Windows host, check whether the network profile is **Private**; use that profile only on a trusted network. Firewall settings or Wi-Fi device isolation can also prevent connections. `/api/pac` uses the IPv4 address on which the API received the request, so use the direct server PAC URL shown in the modal, not a localhost or reverse-proxy URL. App certificate pinning and apps that do not trust user-installed CAs can prevent HTTPS interception. After testing, restore the device's previous Wi-Fi proxy settings and remove the CA.

For an **Android Studio emulator**, choose **Android Studio emulator** in Mobile Setup. With the default ports, download the CA from `http://10.0.2.2:3456/api/ca.crt` and configure the emulator's PAC URL as `http://10.0.2.2:3456/api/pac?target=android-emulator`. The special target points the PAC at `10.0.2.2:3457`, the emulator's address for the host. Alternatively, use manual proxy host `10.0.2.2` and port `3457`; manual proxying sends proxy-aware traffic through ChameleoProxy, not just enabled Intercept URLs, unless bypassed. The modal reflects configured ports. User-installed CA trust and PAC support vary by Android version and app.

Enabled Intercept URLs in SQLite are the source of truth. The server generates each PAC response on demand; no PAC file is maintained on disk. Existing `proxy.pac` snapshots from older versions are no longer updated and can be removed after checking that no external client uses them. For matching URLs, the PAC specifies `PROXY ...; DIRECT`, so clients may connect directly if the proxy is unavailable. PAC responses use `Cache-Control: no-store`, but devices and browsers decide when to reload them, so an intercept URL change may require refreshing the client configuration.

The CA file contains a sensitive private key: restrict access to the server account and back it up securely. On Windows, ensure the containing directory's ACL restricts access. `CA_PATH` can select a stable absolute path when starting from different working directories. Deleting or changing the file creates a new CA on the next start and requires devices to trust it again. The API and proxy are unauthenticated; expose them only to trusted networks and inspect only traffic you have permission to access.

---

## Console Logs & PM2 Logs

### How UI Console Logs Work
Unlike **Network Traffic** (which reads HTTP records from SQLite), the **📜 Console Log** drawer streams live server stdout/stderr diagnostics:
1. [console-logger.ts](apps/server/src/services/console-logger.ts) intercepts `console.log`, `info`, `warn`, `error`, and `debug` while preserving normal terminal output.
2. `AsyncLocalStorage` (`runWithRequestContext`) automatically attaches `{ requestId, method, url, source, ruleType, ruleName }` to any log emitted during a proxy request.
3. Non-log API requests are logged via `morgan` under `[API]`, while `/api/logs*` requests are excluded to avoid noise.
4. Entries are stored in an in-memory ring buffer (configured by `CONSOLE_LOG_BUFFER`, default `500`; not persisted to SQLite) and pushed over `/ws` (`console_init` and `console_log`).
5. **Display modes:** **Grouped** (default—groups logs by `requestId` with a rule-action badge like `Mocked`/`Modified`/`Delayed` and an **Inspect** jump button, while keeping system/API logs inline) or **Stream** (flat chronological view).

### Reading PM2 Terminal Logs
When running via PM2 (`npm run pm2:start`):
* Live stream all processes: `npm run pm2:logs` (or `npx pm2 logs`)
* Server-only or UI-only: `npx pm2 logs server` / `npx pm2 logs ui`
* Log files on disk:
  * `apps/server/logs/server-out.log` & `apps/server/logs/server-error.log`
  * `apps/ui/logs/ui-out.log` & `apps/ui/logs/ui-error.log`

See [PM2_USAGE.md](PM2_USAGE.md) for full PM2 commands.

---

## Database Schema (`chameleoproxy.db`)

ChameleoAPI uses **SQLite** via `better-sqlite3` with `journal_mode = WAL` and `foreign_keys = ON`.

### Entity Relationships

```mermaid
erDiagram
    groups ||--o{ rules : "has (NOT NULL, ON DELETE RESTRICT)"
    groups ||--o{ logs : "tracks (ON DELETE SET NULL)"
    rules  ||--o{ logs : "tracks (ON DELETE SET NULL)"
```

* A `rule` **must** belong to a `group` (`group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE RESTRICT`). Deleting a group with existing rules is blocked at both the database and API/UI layers.
* `logs` retain historical traffic entries even if a group or rule is later deleted (`ON DELETE SET NULL`).
* `logs` are cleared on server startup (`deleteLogs()` in `index.ts`) and pruned automatically if row count exceeds `DB_PRUNE_THRESHOLD`.

### Tables & Columns

#### 1. `groups`
| Column | Type | Constraints / Default | Purpose |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Unique group ID |
| `name` | `TEXT` | `NOT NULL UNIQUE` | Group display name |
| `description` | `TEXT` | — | Optional notes |
| `enabled` | `BOOLEAN` | `DEFAULT TRUE` | Disabling a group skips all rules inside it |
| `color` | `TEXT` | `DEFAULT '#3b82f6'` | Accent color in the UI |
| `created_at` | `DATETIME` | `DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `DATETIME` | `DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

#### 2. `rules`
| Column | Type | Constraints / Default | Purpose |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Unique rule ID |
| `group_id` | `INTEGER` | `NOT NULL REFERENCES groups(id) ON DELETE RESTRICT` | Parent group ID |
| `name` | `TEXT` | `NOT NULL` | Rule name |
| `enabled` | `BOOLEAN` | `DEFAULT TRUE` | Whether the rule is active |
| `priority` | `INTEGER` | `DEFAULT 100` | Higher priority rules match first |
| `method` | `TEXT` | `DEFAULT 'ANY'` | HTTP method filter (`ANY`, `GET`, `POST`, etc.) |
| `intercept_url` | `TEXT` | `NOT NULL` | Wildcard URL pattern (e.g. `https://api.example.com/*`) |
| `matchers` | `JSON` | `DEFAULT '{}'` | Request & response criteria (`method`, `headers`, `queryParams`, `queryStrings`, `bodyMatchers`, `graphql`, `responseStatus`, `responseHeaders`, `responseBodyMatchers`) |
| `rule_type` | `TEXT` | `CHECK (...) DEFAULT 'mock'` | One of `mock`, `modify`, `delay`, `variable_delay`, `timeout`, `redirect` |
| `delay_ms` | `INTEGER` | `DEFAULT 0` | Fixed delay or timeout duration in ms |
| `mock_response_status` | `INTEGER` | — | Status code for `mock` / `redirect` / `timeout` |
| `mock_response_body` | `TEXT` | — | Body template for `mock` responses |
| `mock_response_headers` | `JSON` | `DEFAULT '[]'` | Array of `{ name, value }` headers for `mock` responses |
| `response_config` | `JSON` | `DEFAULT '{}'` | Action config (`contentType`, `modifications`, `textReplacements`, `responseStatus`, `format`, `delayMinMs`, `delayMaxMs`, `timeoutStatus`, `redirectStatus`, `redirectUrl`) |
| `created_at` | `DATETIME` | `DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `DATETIME` | `DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

#### 3. `intercept_urls`
| Column | Type | Constraints / Default | Purpose |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Unique pattern ID |
| `url_pattern` | `TEXT` | `NOT NULL UNIQUE` | Wildcard pattern used in `FindProxyForURL` |
| `enabled` | `BOOLEAN` | `DEFAULT TRUE` | Whether included in `/api/pac` |
| `description` | `TEXT` | `DEFAULT ''` | Optional description |
| `created_at` | `DATETIME` | `DEFAULT CURRENT_TIMESTAMP` | Creation timestamp |
| `updated_at` | `DATETIME` | `DEFAULT CURRENT_TIMESTAMP` | Last update timestamp |

#### 4. `logs`
| Column | Type | Constraints / Default | Purpose |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Sequential log ID |
| `request_id` | `TEXT` | `UNIQUE NOT NULL` | UUID correlating traffic with console logs |
| `group_id` | `INTEGER` | `REFERENCES groups(id) ON DELETE SET NULL` | Matched group ID |
| `rule_id` | `INTEGER` | `REFERENCES rules(id) ON DELETE SET NULL` | Matched rule ID |
| `rule_name` | `TEXT` | — | Matched rule name snapshot |
| `rule_type` | `TEXT` | — | Matched rule type snapshot, when available |
| `method` | `TEXT` | `NOT NULL DEFAULT 'GET'` | HTTP method |
| `url` | `TEXT` | `NOT NULL` | Full request URL |
| `headers` | `JSON` | `DEFAULT '{}'` | Request headers |
| `body` | `TEXT` | — | Request body |
| `query_params` | `JSON` | `DEFAULT '{}'` | Parsed query parameters |
| `response_status` | `INTEGER` | — | Final HTTP status code |
| `response_body` | `TEXT` | — | Final response body |
| `response_headers` | `JSON` | `DEFAULT '{}'` | Final response headers |
| `response_time_ms` | `INTEGER` | — | Total duration in ms |
| `action_taken` | `TEXT` | `CHECK (...) DEFAULT 'not_intercepted'` | `not_intercepted`, `intercepted_no_action`, `mocked`, or `modified` |
| `original_response_body` | `TEXT` | — | Upstream body before modification/override |
| `modified_response_body` | `TEXT` | — | Modified body snapshot |
| `matchers_matched` | `JSON` | `DEFAULT '[]'` | Matched rule name(s) |
| `created_at` | `DATETIME` | `DEFAULT CURRENT_TIMESTAMP` | Timestamp |

---

## REST & WebSocket API

* **Groups:** `GET /api/groups`, `POST /api/groups`, `PUT /api/groups/:id`, `DELETE /api/groups/:id`
* **Rules:** `GET /api/rules`, `GET /api/rules/by-group/:groupId`, `POST /api/rules`, `PUT /api/rules/:id`, `DELETE /api/rules/:id`
* **Export / Import:** `GET /api/export` (`?groupId=<id>`), `POST /api/import`
* **Logs:** `GET /api/logs`, `DELETE /api/logs` (delete all stored traffic logs), `GET /api/logs/recent`, `GET /api/logs/detail/:id`, `GET /api/logs/detail/:id/download`, `GET /api/logs/:action`, `GET /api/logs/export/json`, `GET /api/logs/export/csv`
* **Intercept URLs & PAC:** `GET/POST/PUT/DELETE /api/intercept-urls`, `GET /api/pac`, `POST /api/pac/generate`, `POST /api/pac/launch-chrome`
* **Mobile setup:** `GET /api/ca.crt`, `GET /api/mobile-setup`
* **System:** `GET /health`, `GET /api/config`, `POST /api/config/save`, `GET /api/stats`, `GET /api`, `WS /ws`

---

## Compatibility & Limitations

* **Operating Systems:** Runs on **Windows, macOS, and Linux**. `findChromeExecutable()` checks standard Chrome/Chromium paths on all three platforms.
* **Browsers & Mobile/CLI Clients:**
  * The **Launch Proxy Browser** button specifically launches **Google Chrome** using an isolated temp profile (`chameleoproxy-chrome-profile`) with `--ignore-certificate-errors`.
  * Other browsers and mobile devices can use the proxy or `http://<host-ip>:3456/api/pac` if their proxy settings support it. CLI tools can use the proxy if they support HTTP proxies; PAC support varies by tool. HTTPS interception requires clients to trust the persistent CA.
* **Supported APIs & Payloads:**
  * Works with **REST/HTTP APIs** (JSON, XML, HTML, JavaScript, plain text) and **GraphQL** over HTTP/HTTPS.
  * Binary payloads (images, protobufs, compressed streams without decompression) and non-HTTP/HTTPS protocols (raw WebSockets, gRPC streaming) are passed through without body inspection or modification.
* **Persistence & Buffers:**
  * Traffic `logs` are cleared on server startup (`deleteLogs()`), and live console logs are held in an in-memory ring buffer (`500` entries by default). Groups, rules, and intercept URLs persist in `chameleoproxy.db`.

---

## Roadmap & Planned Enhancements

### Mobile Interception & VPN
* **VPN Service for Mobile Devices:** WireGuard/OpenVPN host tunneling (redirecting TCP `80`/`443` into `ChameleoProxyEngine`) and/or a lightweight on-device VPN companion (`VpnService` on Android, `NEPacketTunnelProvider` on iOS) to intercept cellular/app traffic that bypasses Wi-Fi proxy settings.

### Spec-Driven Mock Server
* **OpenAPI / Swagger / GraphQL Schema Upload:** Upload an API specification file to auto-generate a standalone mock server and rule group with realistic schema-driven responses (types, enums, formats, examples, and dynamic tokens).

### Core Dashboard, Rule Engine & Protocol Enhancements
* **Clone / Duplicate Rule:** One-click duplication of existing rules to create status/error variants quickly.
* **Copy as cURL & Replay Request:** Copy any captured request from `RequestResponseViewer` as a `curl` command or replay it through `ChameleoProxyEngine`.
* **Rule Hit Counters:** Display live match counts and last-matched timestamps on rules in `Groups & Rules`.
* **Import Modes & HAR Import:** Support `Merge (skip duplicates)` / `Replace` on `POST /api/import`, plus `.har` file import from Chrome DevTools.
* **WebSocket Frame Inspection & Mocking:** Intercept, inspect, and mock WebSocket messages via `mockttp`.
* **Headless / CLI Mode:** Run `ChameleoProxyEngine` with a JSON rules bundle from the CLI for CI/CD automated testing.
