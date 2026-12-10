import Database from 'better-sqlite3';
import path from 'path';

const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'chameleoproxy.db');

async function initializeDatabase() {
  console.log('Initializing database with better-sqlite3...');

  const db = new Database(DB_PATH);
  db.pragma('journal_mode = WAL');

  // Create tables - UPDATED SCHEMA
  const SCHEMA = `
    -- Groups table (NEW)
    CREATE TABLE IF NOT EXISTS groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT,
      enabled BOOLEAN DEFAULT TRUE,
      color TEXT DEFAULT '#3b82f6',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Rules table (UPDATED with new fields)
    CREATE TABLE IF NOT EXISTS rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE RESTRICT,
      name TEXT NOT NULL,
      enabled BOOLEAN DEFAULT TRUE,
      priority INTEGER DEFAULT 100,
      method TEXT DEFAULT 'ANY',
      intercept_url TEXT NOT NULL, -- Supports wildcards like "http://*.example.com/*"
      matchers JSON DEFAULT '{}', -- Request & response matching criteria (method, headers, query, body, graphql, responseStatus, responseHeaders, responseBodyMatchers)
      rule_type TEXT CHECK (rule_type IN ('mock', 'modify', 'delay', 'variable_delay', 'timeout', 'redirect')) DEFAULT 'mock',
      delay_ms INTEGER DEFAULT 0,

      -- Mock-specific fields
      mock_response_status INTEGER,
      mock_response_body TEXT,
      mock_response_headers JSON DEFAULT '[]',
      response_config JSON DEFAULT '{}',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS intercept_urls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      url_pattern TEXT NOT NULL UNIQUE,
      enabled BOOLEAN DEFAULT TRUE,
      description TEXT DEFAULT '',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Logs table (UPDATED with action_taken states)
    CREATE TABLE IF NOT EXISTS logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      request_id TEXT UNIQUE NOT NULL,
      group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
      rule_id INTEGER REFERENCES rules(id) ON DELETE SET NULL,
      rule_name TEXT,
      rule_type TEXT,

      -- Request details
      method TEXT NOT NULL DEFAULT 'GET',
      url TEXT NOT NULL,
      headers JSON DEFAULT '{}',
      body TEXT,
      query_params JSON DEFAULT '{}',

      -- Response details
      response_status INTEGER,
      response_body TEXT,
      response_headers JSON DEFAULT '{}',
      response_time_ms INTEGER,

      -- Action taken (NEW FIELD - 4 states)
      action_taken TEXT CHECK (action_taken IN ('not_intercepted', 'intercepted_no_action', 'mocked', 'modified')) DEFAULT 'not_intercepted',

      -- Additional tracking for modify operations
      original_response_body TEXT, -- For modify: store original before modification
      modified_response_body TEXT, -- For modify: store final response
      matchers_matched JSON DEFAULT '[]', -- Which rules matched (for debugging)

      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Indexes for performance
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

  // Insert default group if not exists
  const defaultGroupCheck = db.prepare("SELECT COUNT(*) as count FROM groups WHERE name = 'Default'").get() as { count: number };
  if (!defaultGroupCheck || defaultGroupCheck.count === 0) {
    db.prepare(`INSERT INTO groups (name, description, color) VALUES ('Default', 'Default group for rules', '#3b82f6')`).run();
  }

  // Insert default intercept URL pattern if not exists
  const defaultUrlCheck = db
    .prepare("SELECT COUNT(*) as count FROM intercept_urls WHERE url_pattern = 'http://*.chameleoproxy.local/*'")
    .get() as { count: number };
  if (!defaultUrlCheck || defaultUrlCheck.count === 0) {
    db.prepare(
      `INSERT INTO intercept_urls (url_pattern, enabled, description)
       VALUES ('http://*.chameleoproxy.local/*', 1, 'All chameleoproxy.local requests')`
    ).run();
  }

  db.close();

  console.log('✅ Database initialized successfully');
  console.log(`   Database path: ${DB_PATH}`);
  console.log('   Tables created: groups, rules, logs, intercept_urls');
}

initializeDatabase().catch(console.error);
