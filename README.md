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
* **Traffic Inspector & Diff Viewer:** Inspect request/response headers, query params, and formatted payloads in Monaco Editor (`Request`, `Response`, `Diff`), search full payloads in SQLite, download large bodies, or click **+ Create Rule** directly from a captured request.
* **Live Console Log Drawer:** Streams real-time server `console.*` and `[API]` logs over `/ws`, grouped by `requestId` (with system/startup logs inline), filterable by level, source, and matched/unmatched proxy rules.
* **PAC Routing & One-Click Chrome Launch:** Dynamically generates `/api/pac` from enabled Intercept URLs and launches an isolated Google Chrome session wired to ChameleoProxy via **Connect to PAC**.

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
│   │       ├── app.ts                  # mockttp MITM proxy, rule matching, token resolution, JSONPath/XPath mutations
│   │       ├── routes/
│   │       │   └── index.ts            # REST API routes (/api/groups, /api/rules, /api/logs, /api/intercept-urls, /api/pac, /api/export, /api/import, /health)
│   │       ├── services/
│   │       │   ├── database.ts         # better-sqlite3 connection, schema, CRUD, log trimming & pruning
│   │       │   ├── console-logger.ts   # console.* interceptor, AsyncLocalStorage request correlation, ring buffer
│   │       │   ├── health.ts           # Tracks proxy/DB health and notifies WebSocket listeners
│   │       │   ├── pac-generator.ts    # Generates FindProxyForURL(url, host) PAC scripts
│   │       │   └── websocket.ts        # /ws server: pushes traffic init/log, console_init/console_log, and health events
│   │       └── scripts/
│   │           └── init-db.ts          # Standalone DB initializer (npm run db:init)
│   └── ui/                             # ChameleoDashboard React frontend
│       ├── index.html
│       ├── package.json                # @chameleoproxy/ui
│       ├── vite.config.ts              # Vite dev server & /api, /health, /ws proxy config
│       └── src/
│           ├── App.tsx                 # Root app shell
│           ├── main.tsx                # React entry + ErrorBoundary
│           ├── styles/globals.css      # Dark theme variables, scrollbars, base button/card/badge styles
│           ├── utils/helpers.ts        # Shared parseJsonSafe and getRuleTypeColor helpers
│           └── components/Layout/
│               ├── Layout.tsx          # Top-level state, WebSocket reconnect/backoff, API calls, workspace layout
│               ├── Header.tsx          # Service status dots, PAC hover preview, Connect to PAC launcher, view toggles
│               ├── ResizableGridLayout.tsx # 3-pane split layout, GroupRulesView, RuleDetailView, WelcomeView, InterceptUrlsView
│               ├── ResizablePanel.tsx  # Fixed-header scrollable panel + drag ResizeHandle
│               ├── CollapsibleGroup.tsx# Left-panel collapsible group & rule items with inline toggles
│               ├── GroupRuleForms.tsx  # Group & Rule create/edit forms (Matching Criteria & Response tabs)
│               ├── NetworkTrafficPanel.tsx # Right-panel live traffic list, action filter, SQLite payload search
│               ├── RequestResponseViewer.tsx # Center-panel Request/Response/Diff Monaco inspector
│               ├── ConsoleLogPanel.tsx # Bottom drawer: live server/proxy console logs (Grouped & Stream views)
│               └── ToggleSwitch.tsx    # Accessible pill toggle switch
├── scripts/
│   ├── add-js-extensions.js            # Appends .js extensions to ESM relative imports in apps/server/dist
│   ├── pm2-helper.cjs                  # Shared PM2 CLI helper
│   ├── pm2-start.cjs                   # Start server & UI via PM2
│   ├── pm2-stop.cjs                    # Stop PM2 processes
│   ├── pm2-restart.cjs                 # Restart PM2 processes
│   └── pm2-status.cjs                  # Show PM2 process status
├── .env.example                        # Sample environment configuration
├── ecosystem.config.cjs                # PM2 process definitions (server + ui)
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
* **Node.js** >= 18.0.0
* **npm** >= 10
* **Google Chrome** (optional, required for the one-click **Connect to PAC** launcher)

### Installation & Build
```bash
npm install
cp .env.example .env
npm run build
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
| `DB_PATH` | `apps/server/chameleoproxy.db` | SQLite database file path |
| `LOG_LIMIT` | `100` | Number of recent traffic logs loaded on connect |
| `LOG_PREVIEW_CHARS` | `4000` | Max body preview length in list/WS payloads (full body fetched via `/api/logs/detail/:id`) |
| `DB_PRUNE_THRESHOLD` | `3000` | Row count threshold before pruning old `logs` |
| `DB_PRUNE_COUNT` | `2000` | Number of oldest `logs` rows pruned when threshold is exceeded |
| `CONSOLE_LOG_BUFFER` | `500` | In-memory ring buffer size for live console logs |

---

## Using ChameleoDashboard

1. **Add Intercept URLs:** Click **📡 Intercept URLs** in the header and add wildcard patterns (e.g. `https://api.example.com/*`). Only matching URLs are routed through ChameleoProxyEngine by the PAC file.
2. **Launch Chrome with PAC:** Click **Connect to PAC** in the center of the header. This launches an isolated Chrome instance with `--proxy-pac-url=http://127.0.0.1:3456/api/pac`, `--ignore-certificate-errors`, and `--allow-insecure-localhost`.
   * Hover over **PAC Service** in the header at any time to inspect or copy the generated `proxy.pac` script.
3. **Create Groups & Rules:** Use `+` in **Groups & Rules** to organize rules. Toggle groups or rules on/off directly from the left or center panels without entering edit mode.
   * Disabled groups skip all rules inside them during matching (and visually dim in the UI without altering individual rule toggle states).
   * Groups containing rules cannot be deleted until their rules are removed (`409 Conflict` / UI guard).
4. **Inspect Traffic & Create Rules from Logs:** Click any request in **Network Traffic** to view headers, body, and diffs, or click **+ Create Rule** to prefill a new mock rule from that captured exchange.
5. **Export & Import:** Use **⬇** / **⬆** in **Groups & Rules** (or **⬇ Export** inside a group view) to back up or share rules as JSON.

---

## Console Logs & PM2 Logs

### How UI Console Logs Work
Unlike **Network Traffic** (which reads HTTP records from SQLite), the **📜 Console Log** drawer streams live server stdout/stderr diagnostics:
1. [console-logger.ts](apps/server/src/services/console-logger.ts) intercepts `console.log`, `info`, `warn`, `error`, and `debug` while preserving normal terminal output.
2. `AsyncLocalStorage` (`runWithRequestContext`) automatically attaches `{ requestId, method, url, source, ruleType, ruleName }` to any log emitted during a proxy request.
3. Non-log API requests are logged via `morgan` under `[API]`, while `/api/logs*` polling is excluded to avoid noise.
4. Entries are stored in an in-memory ring buffer (last `500` entries, not persisted to SQLite) and pushed over `/ws` (`console_init` and `console_log`).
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
* `logs` are cleared on server startup (`clearLogs()` in `index.ts`) and pruned automatically if row count exceeds `DB_PRUNE_THRESHOLD`.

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
* **Logs:** `GET /api/logs`, `GET /api/logs/recent`, `GET /api/logs/detail/:id`, `GET /api/logs/detail/:id/download`, `GET /api/logs/:action`, `GET /api/logs/export/json`, `GET /api/logs/export/csv`
* **Intercept URLs & PAC:** `GET/POST/PUT/DELETE /api/intercept-urls`, `GET /api/pac`, `POST /api/pac/generate`, `POST /api/pac/launch-chrome`
* **System:** `GET /health`, `GET /api/config`, `POST /api/config/save`, `GET /api/stats`, `GET /api`, `WS /ws`

---

## Compatibility & Limitations

* **Operating Systems:** Runs on **Windows, macOS, and Linux**. `findChromeExecutable()` checks standard Chrome/Chromium paths on all three platforms.
* **Browsers & Mobile/CLI Clients:**
  * The **Connect to PAC** button specifically launches **Google Chrome** using an isolated temp profile (`chameleoproxy-chrome-profile`) with `--ignore-certificate-errors`.
  * Other browsers, mobile devices, or CLI tools can still route traffic through `127.0.0.1:3457` (or `http://<host-ip>:3456/api/pac`), **provided** they ignore certificate errors or trust the active `mockttp` CA certificate.
  * **Ephemeral HTTPS CA Cert:** `mockttp.generateCACertificate()` generates a new CA certificate in memory on each server start, which is why **Connect to PAC** uses `--ignore-certificate-errors`.
* **Supported APIs & Payloads:**
  * Works with **REST/HTTP APIs** (JSON, XML, HTML, JavaScript, plain text) and **GraphQL** over HTTP/HTTPS.
  * Binary payloads (images, protobufs, compressed streams without decompression) and non-HTTP/HTTPS protocols (raw WebSockets, gRPC streaming) are passed through without body inspection or modification.
* **Persistence & Buffers:**
  * Traffic `logs` are cleared on server startup (`clearLogs()`), and live console logs are held in an in-memory ring buffer (`500` entries by default). Groups, rules, and intercept URLs persist in `chameleoproxy.db`.

---

## Roadmap & Planned Enhancements

### Mobile Interception & VPN
* **Persistent CA Certificate + Download (`GET /api/ca.crt`):** Persist the `mockttp` CA key/cert to disk so mobile devices trust it once across server restarts.
* **LAN-Aware PAC Generation:** Dynamically use the host's LAN IP in `/api/pac` so mobile devices on Wi-Fi can configure the PAC URL without manual edits.
* **Mobile Onboarding QR Codes:** Add a **Mobile Setup** modal in `ChameleoDashboard` with QR codes for the CA cert, proxy address, and PAC URL.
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
* **Persistent Traffic Clear:** Option to purge `logs` in SQLite from the `Network Traffic` panel.
