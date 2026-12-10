import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { notifyHealthChange } from './health';

// Database instance (better-sqlite3)
let db: Database.Database | null = null;
const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'chameleoproxy.db');

export function getLogPreviewChars(): number {
  const val = Number(process.env.LOG_PREVIEW_CHARS || 4000);
  return Number.isFinite(val) && val > 0 ? val : 4000;
}

export function getDbPruneConfig(): { threshold: number; pruneCount: number } {
  const threshold = Number(process.env.DB_PRUNE_THRESHOLD || 3000);
  const pruneCount = Number(process.env.DB_PRUNE_COUNT || 2000);
  return {
    threshold: Number.isFinite(threshold) && threshold > 0 ? threshold : 3000,
    pruneCount: Number.isFinite(pruneCount) && pruneCount > 0 ? pruneCount : 2000
  };
}

// Types for schema
export type Group = {
  id: number;
  name: string;
  description?: string;
  enabled: boolean;
  color: string;
  created_at: string;
  updated_at: string;
};

export type MatcherOperator = '==' | '!=' | 'contains' | 'startsWith' | 'endsWith' | 'regex' | 'exists';

export type KeyValueMatcher = {
  key: string;
  operator: MatcherOperator | string;
  value: string;
};

export type QueryStringMatcher = {
  operator: MatcherOperator | string;
  value: string;
};

export type BodyMatcher = {
  type?: 'jsonpath' | 'xpath' | 'raw' | 'regex' | string;
  path?: string;
  expression?: string;
  operator: MatcherOperator | string;
  value: string;
};

export type GraphQLMatcher = {
  operationType?: 'ANY' | 'query' | 'mutation' | 'subscription';
  operationName?: { operator: string; value: string };
  query?: { operator: string; value: string };
  variables?: Array<{ path: string; operator: string; value: string }>;
};

export type ResponseStatusMatcher = {
  operator: '==' | '!=' | '>=' | '<=' | 'range' | 'in' | string;
  value: string;
};

export type ResponseBodyMatcher = {
  target: 'body' | 'body.json' | 'body.xml' | string;
  path?: string;
  operator: MatcherOperator | string;
  value: string;
};

export type RuleMatchers = {
  method?: string;
  headers?: KeyValueMatcher[];
  queryParams?: KeyValueMatcher[];
  queryStrings?: QueryStringMatcher[];
  bodyMatchers?: BodyMatcher[];
  graphql?: GraphQLMatcher;
  responseStatus?: ResponseStatusMatcher;
  responseHeaders?: KeyValueMatcher[];
  responseBodyMatchers?: ResponseBodyMatcher[];
};

export type Rule = {
  id: number;
  group_id: number;
  name: string;
  enabled: boolean;
  priority: number;
  method?: string;
  intercept_url: string;
  matchers: RuleMatchers | string;
  rule_type: 'mock' | 'modify' | 'delay' | 'variable_delay' | 'timeout' | 'redirect';
  delay_ms?: number;
  mock_response_status?: number;
  mock_response_body?: string;
  mock_response_headers?: any[];
  response_config?: any;
  created_at: string;
  updated_at: string;
};

export type LogEntry = {
  id: number;
  request_id: string;
  group_id?: number;
  rule_id?: number;
  rule_name?: string;
  rule_type?: Rule['rule_type'] | null;
  method: string;
  url: string;
  headers: any;
  body?: string;
  query_params: any;
  response_status?: number;
  response_body?: string;
  response_body_length?: number;
  response_body_truncated?: boolean;
  response_headers?: any;
  response_time_ms?: number;
  action_taken: 'not_intercepted' | 'intercepted_no_action' | 'mocked' | 'modified';
  original_response_body?: string;
  original_response_body_length?: number;
  original_response_body_truncated?: boolean;
  modified_response_body?: string;
  modified_response_body_length?: number;
  modified_response_body_truncated?: boolean;
  is_modified_unchanged?: boolean;
  matchers_matched: any;
  created_at: string;
};

export type InterceptUrl = {
  id: number;
  url_pattern: string;
  enabled: boolean;
  description?: string;
  created_at: string;
  updated_at: string;
};

/**
 * Trim large body fields for lightweight list/WebSocket payloads while preserving
 * full character counts and truncation flags.
 */
export function trimLogBodies<T extends Record<string, any>>(
  entry: T,
  previewChars: number = getLogPreviewChars()
): T & {
  response_body_length?: number;
  response_body_truncated?: boolean;
  original_response_body_length?: number;
  original_response_body_truncated?: boolean;
  modified_response_body_length?: number;
  modified_response_body_truncated?: boolean;
  is_modified_unchanged?: boolean;
} {
  const out: any = { ...entry };
  const fields = ['response_body', 'original_response_body', 'modified_response_body'] as const;

  if (entry.action_taken === 'modified' && typeof entry.original_response_body === 'string' && typeof entry.response_body === 'string') {
    out.is_modified_unchanged = entry.original_response_body === entry.response_body;
  }

  for (const field of fields) {
    const val = out[field];
    if (typeof val === 'string') {
      const len = val.length;
      out[`${field}_length`] = len;
      if (len > previewChars) {
        out[field] = val.slice(0, previewChars);
        out[`${field}_truncated`] = true;
      } else {
        out[`${field}_truncated`] = false;
      }
    }
  }

  return out;
}

function ensureDb(): Database.Database {
  if (!db) {
    initDatabaseSync();
  }
  return db!;
}

export function closeDatabase(): void {
  if (db) {
    try {
      db.close();
    } catch {
      // Ignore close errors
    }
    db = null;
  }
}

export function isDatabaseConnected(): boolean {
  if (!db) return false;
  try {
    db.prepare('SELECT 1').get();
    return true;
  } catch {
    return false;
  }
}

function initDatabaseSync(): void {
  if (db) return;

  db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('foreign_keys = ON');

  const SCHEMA = `
    CREATE TABLE IF NOT EXISTS groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT,
      enabled BOOLEAN DEFAULT TRUE,
      color TEXT DEFAULT '#3b82f6',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      enabled BOOLEAN DEFAULT TRUE,
      priority INTEGER DEFAULT 100,
      method TEXT DEFAULT 'ANY',
      intercept_url TEXT NOT NULL,
      matchers JSON DEFAULT '{}',
      rule_type TEXT CHECK (rule_type IN ('mock', 'modify', 'delay', 'variable_delay', 'timeout', 'redirect')) DEFAULT 'mock',
      delay_ms INTEGER DEFAULT 0,
      mock_response_status INTEGER,
      mock_response_body TEXT,
      mock_response_headers JSON DEFAULT '[]',
      response_config JSON DEFAULT '{}',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id TEXT UNIQUE NOT NULL,
      group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
      rule_id INTEGER REFERENCES rules(id) ON DELETE SET NULL,
      rule_name TEXT,
      rule_type TEXT,
      method TEXT NOT NULL DEFAULT 'GET',
      url TEXT NOT NULL,
      headers JSON DEFAULT '{}',
      body TEXT,
      query_params JSON DEFAULT '{}',
      response_status INTEGER,
      response_body TEXT,
      response_headers JSON DEFAULT '{}',
      response_time_ms INTEGER,
      action_taken TEXT CHECK (action_taken IN ('not_intercepted', 'intercepted_no_action', 'mocked', 'modified')) DEFAULT 'not_intercepted',
      original_response_body TEXT,
      modified_response_body TEXT,
      matchers_matched JSON DEFAULT '[]',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS intercept_urls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url_pattern TEXT NOT NULL UNIQUE,
      enabled BOOLEAN DEFAULT TRUE,
      description TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE INDEX IF NOT EXISTS idx_logs_request_id ON logs(request_id);
    CREATE INDEX IF NOT EXISTS idx_logs_created_at ON logs(created_at);
    CREATE INDEX IF NOT EXISTS idx_logs_url ON logs(url);
    CREATE INDEX IF NOT EXISTS idx_logs_method ON logs(method);
    CREATE INDEX IF NOT EXISTS idx_logs_action_taken ON logs(action_taken);
    CREATE INDEX IF NOT EXISTS idx_rules_group_id ON rules(group_id);
    CREATE INDEX IF NOT EXISTS idx_rules_enabled ON rules(enabled);
    CREATE INDEX IF NOT EXISTS idx_rules_intercept_url ON rules(intercept_url);
    CREATE INDEX IF NOT EXISTS idx_intercept_urls_enabled ON intercept_urls(enabled);
  `;

  db.exec(SCHEMA);

  const logColumns = db.pragma('table_info(logs)') as Array<{ name: string }>;
  if (!logColumns.some((column) => column.name === 'rule_type')) {
    db.exec('ALTER TABLE logs ADD COLUMN rule_type TEXT');
  }

  // Insert default group if not exists
  const defaultCount = db
    .prepare("SELECT COUNT(*) as count FROM groups WHERE name = 'Default'")
    .get() as { count: number };
  if (!defaultCount || defaultCount.count === 0) {
    db.prepare(`INSERT INTO groups (name, description, color) VALUES ('Default', 'Default group for rules', '#3b82f6')`).run();
  }

  console.log(`✅ Database initialized successfully (better-sqlite3: ${DB_PATH})`);
}

// Initialize database connection
export async function initDatabase(): Promise<void> {
  if (db) {
    console.log('Database already initialized');
    return;
  }

  try {
    initDatabaseSync();
    notifyHealthChange();
  } catch (error) {
    console.error('❌ Failed to initialize database:', error);
    notifyHealthChange();
    throw error;
  }
}

// ============ GROUP FUNCTIONS ============

export function getGroups(): Group[] {
  const database = ensureDb();
  const rows = database.prepare('SELECT * FROM groups ORDER BY id').all() as any[];
  return rows.map((row) => ({ ...row, enabled: Boolean(row.enabled) }));
}

export function createGroup(
  name: string,
  description?: string,
  enabled: boolean = true,
  color: string = '#3b82f6'
): number {
  const database = ensureDb();
  const info = database
    .prepare('INSERT INTO groups (name, description, enabled, color) VALUES (?, ?, ?, ?)')
    .run(name, description || '', enabled ? 1 : 0, color);
  return Number(info.lastInsertRowid);
}

const ALLOWED_GROUP_UPDATE_FIELDS = new Set(['name', 'description', 'enabled', 'color']);
const ALLOWED_RULE_UPDATE_FIELDS = new Set([
  'group_id',
  'name',
  'enabled',
  'priority',
  'method',
  'intercept_url',
  'matchers',
  'rule_type',
  'delay_ms',
  'mock_response_status',
  'mock_response_body',
  'mock_response_headers',
  'response_config'
]);
const ALLOWED_INTERCEPT_URL_UPDATE_FIELDS = new Set(['url_pattern', 'enabled', 'description']);

export function updateGroup(id: number, updates: Partial<Group>): void {
  const database = ensureDb();
  const entries = Object.entries(updates).filter(([key]) => ALLOWED_GROUP_UPDATE_FIELDS.has(key));
  if (!entries.length) return;

  const setClause = entries.map(([key]) => `${key} = ?`).join(', ');
  const values = entries.map(([key, value]) => (key === 'enabled' ? (value ? 1 : 0) : value));

  const sql = `UPDATE groups SET ${setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
  database.prepare(sql).run(...values, id);
}

export function deleteGroup(id: number): void {
  const database = ensureDb();
  database.prepare('DELETE FROM groups WHERE id = ?').run(id);
}

// ============ RULE FUNCTIONS ============

export function getRules(): Rule[] {
  const database = ensureDb();
  const rows = database
    .prepare(
      `SELECT r.*, g.name as group_name, g.color as group_color, g.enabled as group_enabled
       FROM rules r
       LEFT JOIN groups g ON r.group_id = g.id
       ORDER BY r.priority DESC, r.id ASC`
    )
    .all() as any[];
  return rows.map((row) => ({
    ...row,
    enabled: Boolean(row.enabled),
    group_enabled: row.group_enabled === undefined || row.group_enabled === null ? true : Boolean(row.group_enabled)
  }));
}

export function getRulesByGroupId(groupId?: number): Rule[] {
  const database = ensureDb();
  let sql = `
    SELECT r.*, g.name as group_name, g.color as group_color
    FROM rules r
    LEFT JOIN groups g ON r.group_id = g.id
  `;
  const params: any[] = [];

  if (groupId) {
    sql += ` WHERE r.group_id = ?`;
    params.push(groupId);
  }

  sql += ` ORDER BY r.priority DESC, r.id ASC`;

  const rows = database.prepare(sql).all(...params) as any[];
  return rows.map((row) => ({ ...row, enabled: Boolean(row.enabled) }));
}

export function createRule(rule: Omit<Rule, 'id' | 'created_at' | 'updated_at'>): number {
  if (!rule.group_id) {
    throw new Error('group_id is required when creating a rule');
  }
  const database = ensureDb();
  const stmt = database.prepare(`
    INSERT INTO rules (group_id, name, enabled, priority, method, intercept_url, matchers, rule_type,
                       delay_ms, mock_response_status, mock_response_body, mock_response_headers, response_config)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const info = stmt.run(
    rule.group_id,
    rule.name,
    rule.enabled !== undefined ? (rule.enabled ? 1 : 0) : 1,
    rule.priority ?? 100,
    rule.method || 'ANY',
    rule.intercept_url,
    typeof rule.matchers === 'string' ? rule.matchers : JSON.stringify(rule.matchers || {}),
    rule.rule_type || 'mock',
    rule.delay_ms ?? 0,
    rule.mock_response_status ?? 200,
    rule.mock_response_body ?? null,
    typeof rule.mock_response_headers === 'string'
      ? rule.mock_response_headers
      : JSON.stringify(rule.mock_response_headers || []),
    typeof rule.response_config === 'string' ? rule.response_config : JSON.stringify(rule.response_config || {})
  );

  return Number(info.lastInsertRowid);
}

export function updateRule(id: number, updates: Partial<Rule>): void {
  const database = ensureDb();
  const entries = Object.entries(updates).filter(
    ([key, value]) => ALLOWED_RULE_UPDATE_FIELDS.has(key) && !(key === 'group_id' && (value === null || value === undefined))
  );
  if (!entries.length) return;

  const setClause = entries.map(([key]) => `${key} = ?`).join(', ');
  const values = entries.map(([key, value]) => {
    if (key === 'enabled') return value ? 1 : 0;
    if (
      (key === 'matchers' ||
        key === 'mock_response_headers' ||
        key === 'response_config') &&
      typeof value !== 'string'
    ) {
      return JSON.stringify(value || (key === 'mock_response_headers' ? [] : {}));
    }
    return value ?? null;
  });

  const sql = `UPDATE rules SET ${setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
  database.prepare(sql).run(...values, id);
}

export function deleteRule(id: number): void {
  const database = ensureDb();
  database.prepare('DELETE FROM rules WHERE id = ?').run(id);
}

// ============ LOG FUNCTIONS ============

export function deleteLogs(): { deletedCount: number; deleteThroughId: number } {
  const database = ensureDb();
  return database.transaction(() => {
    const { deleteThroughId } = database.prepare(
      "SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'logs'), 0) AS deleteThroughId"
    ).get() as { deleteThroughId: number };
    const result = database.prepare('DELETE FROM logs').run();
    return { deletedCount: result.changes, deleteThroughId };
  })();
}

export function pruneOldLogsIfNeeded(): number {
  const database = ensureDb();
  const { threshold, pruneCount } = getDbPruneConfig();
  const countRow = database.prepare('SELECT COUNT(*) as count FROM logs').get() as { count: number };
  const total = countRow?.count ?? 0;

  if (total > threshold) {
    const info = database
      .prepare('DELETE FROM logs WHERE id IN (SELECT id FROM logs ORDER BY id ASC LIMIT ?)')
      .run(pruneCount);
    console.log(`[DB] Pruned ${info.changes} old log rows (total was ${total}, threshold ${threshold})`);
    return info.changes;
  }
  return 0;
}

export function addLog(logEntry: Omit<LogEntry, 'id' | 'created_at'>): number {
  const database = ensureDb();

  const stmt = database.prepare(`
    INSERT INTO logs (request_id, group_id, rule_id, rule_name, rule_type, method, url, headers, body,
                      query_params, response_status, response_body, response_headers,
                      response_time_ms, action_taken, original_response_body, modified_response_body, matchers_matched)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const info = stmt.run(
    logEntry.request_id,
    logEntry.group_id || null,
    logEntry.rule_id || null,
    logEntry.rule_name || null,
    logEntry.rule_type ?? null,
    logEntry.method,
    logEntry.url,
    JSON.stringify(logEntry.headers || {}),
    logEntry.body || null,
    JSON.stringify(logEntry.query_params || {}),
    logEntry.response_status || null,
    logEntry.response_body ?? null,
    JSON.stringify(logEntry.response_headers || {}),
    logEntry.response_time_ms ?? null,
    logEntry.action_taken,
    logEntry.original_response_body ?? null,
    logEntry.modified_response_body ?? null,
    JSON.stringify(logEntry.matchers_matched || [])
  );

  pruneOldLogsIfNeeded();

  return Number(info.lastInsertRowid);
}

export function getLogById(id: number): LogEntry | null {
  const database = ensureDb();
  const row = database.prepare('SELECT * FROM logs WHERE id = ?').get(id) as LogEntry | undefined;
  return row || null;
}

export function getLogsByFilter(filters: Record<string, string>, includeFullBodies: boolean = false): LogEntry[] {
  const database = ensureDb();

  let sql = `SELECT * FROM logs WHERE 1=1`;
  const params: any[] = [];

  if (filters.url) {
    sql += ` AND url LIKE ?`;
    params.push(`%${filters.url}%`);
  }
  if (filters.method) {
    sql += ` AND UPPER(method) = ?`;
    params.push(filters.method.toUpperCase());
  }
  if (filters.status) {
    sql += ` AND response_status = ?`;
    params.push(parseInt(filters.status, 10));
  }
  if (filters.action) {
    if (filters.action === 'modified_unchanged') {
      sql += ` AND action_taken = 'modified' AND original_response_body IS NOT NULL AND response_body IS NOT NULL AND original_response_body = response_body`;
    } else {
      sql += ` AND action_taken = ?`;
      params.push(filters.action);
    }
  }
  if (filters.displayAction) {
    const unchanged = `original_response_body IS NOT NULL AND response_body IS NOT NULL AND original_response_body = response_body`;
    const matched = `(rule_type IS NOT NULL OR rule_id IS NOT NULL OR NULLIF(rule_name, '') IS NOT NULL OR COALESCE(action_taken, '') IN ('mocked', 'modified'))`;
    switch (filters.displayAction) {
      case 'matched':
        sql += ` AND ${matched}`;
        break;
      case 'mocked':
        sql += ` AND action_taken = 'mocked' AND (rule_type = 'mock' OR rule_type IS NULL)`;
        break;
      case 'modified':
        sql += ` AND action_taken = 'modified' AND NOT (${unchanged})`;
        break;
      case 'modified_unchanged':
        sql += ` AND action_taken = 'modified' AND ${unchanged}`;
        break;
      case 'intercepted_no_action':
        sql += ` AND action_taken = 'intercepted_no_action' AND NOT ${matched}`;
        break;
      case 'not_intercepted':
        sql += ` AND action_taken = 'not_intercepted'`;
        break;
      case 'redirect':
      case 'timeout':
      case 'delay':
      case 'variable_delay':
        sql += ` AND rule_type = ?`;
        params.push(filters.displayAction);
        break;
      default:
        throw new Error(`Unsupported traffic action: ${filters.displayAction}`);
    }
  }
  if (filters.groupId) {
    sql += ` AND group_id = ?`;
    params.push(parseInt(filters.groupId, 10));
  }
  if (filters.q && filters.q.trim()) {
    const q = `%${filters.q.trim()}%`;
    sql += ` AND (
      url LIKE ? OR
      method LIKE ? OR
      CAST(response_status AS TEXT) LIKE ? OR
      action_taken LIKE ? OR
      COALESCE(rule_name, '') LIKE ? OR
      COALESCE(rule_type, '') LIKE ? OR
      COALESCE(headers, '') LIKE ? OR
      COALESCE(body, '') LIKE ? OR
      COALESCE(query_params, '') LIKE ? OR
      COALESCE(response_headers, '') LIKE ? OR
      COALESCE(response_body, '') LIKE ? OR
      COALESCE(original_response_body, '') LIKE ? OR
      COALESCE(modified_response_body, '') LIKE ?
    )`;
    params.push(q, q, q, q, q, q, q, q, q, q, q, q, q);
  }

  const limitVal = parseInt(filters.limit || '100', 10) || 100;
  sql += ` ORDER BY id DESC LIMIT ?`;
  params.push(Math.min(Math.max(limitVal, 1), 1000));

  const rows = database.prepare(sql).all(...params) as any[];
  return includeFullBodies ? rows : rows.map((row) => trimLogBodies(row));
}

export function getLogsByAction(action: string): LogEntry[] {
  const database = ensureDb();
  const rows = database
    .prepare('SELECT * FROM logs WHERE action_taken = ? ORDER BY id DESC LIMIT 100')
    .all(action) as any[];
  return rows.map((row) => trimLogBodies(row));
}

export function getRecentLogs(limit: number = 300): LogEntry[] {
  const database = ensureDb();
  const rows = database.prepare('SELECT * FROM logs ORDER BY id DESC LIMIT ?').all(limit) as any[];
  return rows.map((row) => trimLogBodies(row));
}

// ============ STATISTICS FUNCTIONS ============

export function getStatsForPeriod(start: string, end: string): Record<string, number> {
  const database = ensureDb();
  const row = database
    .prepare(
      `SELECT
        COUNT(*) as total_requests,
        SUM(CASE WHEN action_taken = 'mocked' AND (rule_type = 'mock' OR rule_type IS NULL) THEN 1 ELSE 0 END) as mock_responses,
        SUM(CASE WHEN action_taken = 'modified' THEN 1 ELSE 0 END) as modified_responses,
        SUM(CASE WHEN action_taken = 'not_intercepted' THEN 1 ELSE 0 END) as forwarded_requests,
        AVG(response_time_ms) as avg_response_time
      FROM logs
      WHERE created_at >= ? AND created_at < ?`
    )
    .get(start, end) as Record<string, number> | undefined;

  if (!row) return {};
  return {
    total_requests: row.total_requests || 0,
    mock_responses: row.mock_responses || 0,
    modified_responses: row.modified_responses || 0,
    forwarded_requests: row.forwarded_requests || 0,
    avg_response_time: row.avg_response_time || 0
  };
}

// Helper to checkpoint WAL database to disk (better-sqlite3 writes directly on commit)
export function saveDatabase(): void {
  if (!db) return;
  try {
    db.pragma('wal_checkpoint(PASSIVE)');
  } catch (err) {
    console.warn('WAL checkpoint warning:', err);
  }
}

// ============ INTERCEPT URL FUNCTIONS ============

export function getInterceptUrls(): InterceptUrl[] {
  const database = ensureDb();
  const rows = database.prepare('SELECT * FROM intercept_urls ORDER BY id DESC').all() as any[];
  return rows.map((row) => ({ ...row, enabled: Boolean(row.enabled) }));
}

export function createInterceptUrl(
  url_pattern: string,
  enabled: boolean = true,
  description?: string
): number {
  const database = ensureDb();
  const info = database
    .prepare('INSERT INTO intercept_urls (url_pattern, enabled, description) VALUES (?, ?, ?)')
    .run(url_pattern, enabled ? 1 : 0, description || '');
  return Number(info.lastInsertRowid);
}

export function updateInterceptUrl(id: number, updates: Partial<InterceptUrl>): void {
  const database = ensureDb();
  const entries = Object.entries(updates).filter(([key]) => ALLOWED_INTERCEPT_URL_UPDATE_FIELDS.has(key));
  if (!entries.length) return;

  const setClause = entries.map(([key]) => `${key} = ?`).join(', ');
  const values = entries.map(([key, value]) => (key === 'enabled' ? (value ? 1 : 0) : value));

  const sql = `UPDATE intercept_urls SET ${setClause}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
  database.prepare(sql).run(...values, id);
}

export function deleteInterceptUrl(id: number): void {
  const database = ensureDb();
  database.prepare('DELETE FROM intercept_urls WHERE id = ?').run(id);
}

export function getEnabledInterceptUrls(): InterceptUrl[] {
  const database = ensureDb();
  const rows = database.prepare('SELECT * FROM intercept_urls WHERE enabled = 1 ORDER BY id').all() as any[];
  return rows.map((row) => ({ ...row, enabled: Boolean(row.enabled) }));
}
