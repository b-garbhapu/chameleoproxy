import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import {
  getGroups,
  createGroup,
  updateGroup,
  deleteGroup,
  getRules,
  getRulesByGroupId,
  createRule,
  updateRule,
  deleteRule,
  getLogsByFilter,
  getLogsByAction,
  getRecentLogs,
  getLogById,
  deleteLogs,
  getLogPreviewChars,
  getDbPruneConfig,
  getStatsForPeriod,
  saveDatabase,
  getInterceptUrls,
  createInterceptUrl,
  updateInterceptUrl,
  deleteInterceptUrl,
  getEnabledInterceptUrls
} from '../services/database';
import { generatePACFile } from '../services/pac-generator';
import { getHealthStatus } from '../services/health';
import type { CertificateAuthority } from '../services/ca';
import { getLanAddresses, getRequestProxyHost } from '../services/network';
import { broadcastTrafficDeleted } from '../services/websocket';

export function setupRoutes(app: express.Express, ca?: CertificateAuthority) {
  // ============ GROUPS API ============

  app.get('/api/groups', (req, res) => {
    const groups = getGroups();
    res.json({ data: groups });
  });

  app.post('/api/groups', (req, res) => {
    try {
      const group = createGroup(req.body.name, req.body.description, req.body.enabled || true, req.body.color);
      res.status(201).json({ id: group, message: 'Group created' });
    } catch (error) {
      console.error('Error creating group:', error);
      res.status(500).json({ error: 'Failed to create group' });
    }
  });

  app.put('/api/groups/:id', (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = req.body;
      updateGroup(id, updates);
      res.json({ message: 'Group updated' });
    } catch (error) {
      console.error('Error updating group:', error);
      res.status(500).json({ error: 'Failed to update group' });
    }
  });

  app.delete('/api/groups/:id', (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const groupRules = getRulesByGroupId(id);
      if (groupRules.length > 0) {
        return res.status(409).json({
          error: `Cannot delete group while it still contains ${groupRules.length} rule(s). Please delete the rules first.`
        });
      }
      deleteGroup(id);
      res.json({ message: 'Group deleted' });
    } catch (error) {
      console.error('Error deleting group:', error);
      res.status(500).json({ error: 'Failed to delete group' });
    }
  });

  // ============ RULES API ============

  app.get('/api/rules', (req, res) => {
    const rules = getRules();
    res.json({ data: rules });
  });

  app.get('/api/rules/by-group/:groupId', (req, res) => {
    try {
      const groupId = parseInt(req.params.groupId);
      const rules = getRulesByGroupId(groupId);
      res.json({ data: rules });
    } catch (error) {
      console.error('Error fetching rules by group:', error);
      res.status(500).json({ error: 'Failed to fetch rules' });
    }
  });

  app.post('/api/rules', (req, res) => {
    try {
      if (!req.body?.group_id) {
        return res.status(400).json({ error: 'group_id is required' });
      }
      const rule = createRule(req.body);
      res.status(201).json({ id: rule, message: 'Rule created' });
    } catch (error) {
      console.error('Error creating rule:', error);
      res.status(500).json({ error: 'Failed to create rule' });
    }
  });

  app.put('/api/rules/:id', (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const updates = req.body;
      updateRule(id, updates);
      saveDatabase(); // Save to file after update
      res.json({ message: 'Rule updated' });
    } catch (error) {
      console.error('Error updating rule:', error);
      res.status(500).json({ error: 'Failed to update rule' });
    }
  });

  app.delete('/api/rules/:id', (req, res) => {
    try {
      const id = parseInt(req.params.id);
      deleteRule(id);
      saveDatabase(); // Save to file after delete
      res.json({ message: 'Rule deleted' });
    } catch (error) {
      console.error('Error deleting rule:', error);
      res.status(500).json({ error: 'Failed to delete rule' });
    }
  });

  // ============ EXPORT / IMPORT API ============

  app.get('/api/export', (req, res) => {
    try {
      const groupIdParam = req.query.groupId ? Number(req.query.groupId) : null;
      const allGroups = getGroups();
      const allRules = getRules();

      const groups = groupIdParam
        ? allGroups.filter((g) => g.id === groupIdParam)
        : allGroups;
      const rules = groupIdParam
        ? allRules.filter((r) => r.group_id === groupIdParam)
        : allRules;

      const payload = {
        app: 'ChameleoProxy',
        version: 1,
        exportedAt: new Date().toISOString(),
        groups,
        rules
      };

      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="chameleoproxy-${groupIdParam ? `group-${groupIdParam}` : 'all'}-${new Date().toISOString().slice(0, 10)}.json"`
      );
      res.send(JSON.stringify(payload, null, 2));
    } catch (error) {
      console.error('Error exporting groups/rules:', error);
      res.status(500).json({ error: 'Failed to export groups and rules' });
    }
  });

  app.post('/api/import', (req, res) => {
    try {
      const body = req.body;
      if (!body || (!Array.isArray(body.groups) && !Array.isArray(body.rules))) {
        return res.status(400).json({ error: 'Invalid import payload: expected groups and/or rules arrays' });
      }

      const incomingGroups: any[] = Array.isArray(body.groups) ? body.groups : [];
      const incomingRules: any[] = Array.isArray(body.rules) ? body.rules : [];

      const existingGroups = getGroups();
      const groupByName = new Map<string, number>();
      for (const g of existingGroups) {
        groupByName.set(g.name.toLowerCase(), g.id);
      }

      const oldToNewGroupId = new Map<number, number>();
      let groupsCreated = 0;

      for (const g of incomingGroups) {
        if (!g || !g.name) continue;
        const nameKey = String(g.name).trim().toLowerCase();
        const existingId = groupByName.get(nameKey);
        if (existingId !== undefined) {
          if (g.id !== undefined) oldToNewGroupId.set(Number(g.id), existingId);
        } else {
          const newId = createGroup(
            String(g.name).trim(),
            g.description ? String(g.description) : '',
            g.enabled !== undefined ? Boolean(g.enabled) : true,
            g.color ? String(g.color) : '#3b82f6'
          );
          groupByName.set(nameKey, newId);
          if (g.id !== undefined) oldToNewGroupId.set(Number(g.id), newId);
          groupsCreated++;
        }
      }

      const fallbackGroupId =
        existingGroups[0]?.id ??
        Array.from(groupByName.values())[0] ??
        createGroup('Default', 'Default group for rules', true, '#3b82f6');
      let rulesCreated = 0;

      for (const r of incomingRules) {
        if (!r || !r.name || !r.intercept_url) continue;
        const mappedGroupId =
          r.group_id !== undefined && oldToNewGroupId.has(Number(r.group_id))
            ? oldToNewGroupId.get(Number(r.group_id))!
            : r.group_name && groupByName.has(String(r.group_name).toLowerCase())
              ? groupByName.get(String(r.group_name).toLowerCase())!
              : fallbackGroupId;

        createRule({
          group_id: mappedGroupId,
          name: String(r.name),
          enabled: r.enabled !== undefined ? Boolean(r.enabled) : true,
          priority: r.priority !== undefined ? Number(r.priority) : 100,
          method: r.method || 'ANY',
          intercept_url: String(r.intercept_url),
          matchers: r.matchers || {},
          rule_type: r.rule_type || 'mock',
          delay_ms: r.delay_ms !== undefined ? Number(r.delay_ms) : 0,
          mock_response_status: r.mock_response_status,
          mock_response_body: r.mock_response_body,
          mock_response_headers: r.mock_response_headers || [],
          response_config: r.response_config || {}
        });
        rulesCreated++;
      }

      saveDatabase();

      res.status(201).json({
        message: `Imported ${groupsCreated} new group(s) and ${rulesCreated} rule(s)`,
        groupsCreated,
        rulesCreated
      });
    } catch (error) {
      console.error('Error importing groups/rules:', error);
      res.status(500).json({ error: 'Failed to import groups and rules' });
    }
  });

  // ============ LOGS API ============

  app.get('/api/logs', (req, res) => {
    try {
      const filters = req.query as Record<string, string>;
      const logs = getLogsByFilter(filters);
      res.json({ data: logs });
    } catch (error) {
      console.error('Error fetching logs:', error);
      res.status(500).json({ error: 'Failed to fetch logs' });
    }
  });

  app.delete('/api/logs', (req, res) => {
    try {
      const result = deleteLogs();
      broadcastTrafficDeleted(result.deleteThroughId);
      res.json(result);
    } catch (error) {
      console.error('Error deleting traffic logs:', error);
      res.status(500).json({ error: 'Failed to delete traffic logs' });
    }
  });

  app.get('/api/logs/recent', (req, res) => {
    try {
      const limit = parseInt(req.query.limit as string) || Number(process.env.LOG_LIMIT || 300) || 300;
      const logs = getRecentLogs(limit);
      res.json({ data: logs });
    } catch (error) {
      console.error('Error fetching recent logs:', error);
      res.status(500).json({ error: 'Failed to fetch logs' });
    }
  });

  app.get('/api/logs/detail/:id', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid log ID' });
        return;
      }
      const log = getLogById(id);
      if (!log) {
        res.status(404).json({ error: 'Log not found' });
        return;
      }
      res.json({ data: log });
    } catch (error) {
      console.error('Error fetching log detail:', error);
      res.status(500).json({ error: 'Failed to fetch log detail' });
    }
  });

  app.get('/api/logs/detail/:id/download', (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid log ID' });
        return;
      }
      const log = getLogById(id);
      if (!log) {
        res.status(404).json({ error: 'Log not found' });
        return;
      }
      const which = String(req.query.field || 'response_body');
      const content =
        which === 'original_response_body'
          ? log.original_response_body || ''
          : which === 'modified_response_body'
            ? log.modified_response_body || ''
            : log.response_body || '';

      const trimmed = content.trim();
      let ext = 'txt';
      let contentType = 'text/plain; charset=utf-8';
      if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
        ext = 'json';
        contentType = 'application/json; charset=utf-8';
      } else if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html') || trimmed.includes('<body')) {
        ext = 'html';
        contentType = 'text/html; charset=utf-8';
      } else if (trimmed.startsWith('<')) {
        ext = 'xml';
        contentType = 'application/xml; charset=utf-8';
      }

      res.setHeader('Content-Type', contentType);
      res.setHeader('Content-Disposition', `attachment; filename="log-${id}-${which}.${ext}"`);
      res.send(content);
    } catch (error) {
      console.error('Error downloading log body:', error);
      res.status(500).json({ error: 'Failed to download log body' });
    }
  });

  app.get('/api/logs/:action', (req, res) => {
    try {
      const action = req.params.action;
      const logs = getLogsByAction(action);
      res.json({ data: logs });
    } catch (error) {
      console.error('Error fetching logs by action:', error);
      res.status(500).json({ error: 'Failed to fetch logs' });
    }
  });

  app.get('/api/logs/export/json', (req, res) => {
    try {
      const filters = req.query as Record<string, string>;
      const logs = getLogsByFilter(filters, true);
      const json = JSON.stringify(logs, null, 2);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', 'attachment; filename="logs.json"');
      res.send(json);
    } catch (error) {
      console.error('Error exporting logs:', error);
      res.status(500).json({ error: 'Failed to export logs' });
    }
  });

  app.get('/api/logs/export/csv', (req, res) => {
    try {
      const filters = req.query as Record<string, string>;
      const logs = getLogsByFilter(filters);

      const headers = ['timestamp', 'method', 'url', 'status', 'action_taken', 'response_time_ms'];
      const rows = logs.map(log => [
        log.created_at || '',
        log.method,
        log.url,
        (log as any).response_status || '',
        log.action_taken,
        (log as any).response_time_ms || ''
      ]);

      const csv = [headers.join(','), ...rows.map(row => row.map(cell => `"${cell}"`).join(','))].join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename="logs.csv"');
      res.send(csv);
    } catch (error) {
      console.error('Error exporting logs:', error);
      res.status(500).json({ error: 'Failed to export logs' });
    }
  });

  // ============ CONFIGURATION API ============

  app.get('/api/config', (req, res) => {
    const prune = getDbPruneConfig();
    res.json({
      port: Number(process.env.PORT || 3456),
      proxy_port: Number(process.env.PROXY_PORT || 3457),
      ui_port: Number(process.env.UI_PORT || 3000),
      log_limit: Number(process.env.LOG_LIMIT || 300),
      log_preview_chars: getLogPreviewChars(),
      db_prune_threshold: prune.threshold,
      db_prune_count: prune.pruneCount,
      host: process.env.HOST || '0.0.0.0',
      db_path: process.env.DB_PATH,
    });
  });

  app.post('/api/config/save', (req, res) => {
    try {
      saveDatabase();
      res.json({ message: 'Configuration saved' });
    } catch (error) {
      console.error('Error saving config:', error);
      res.status(500).json({ error: 'Failed to save configuration' });
    }
  });

  // ============ STATS API ============

  app.get('/api/stats', (req, res) => {
    try {
      const now = new Date();
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const stats = getStatsForPeriod(startOfDay.toISOString(), now.toISOString());

      res.json({
        total_rules: getRules().length,
        total_groups: getGroups().length,
        mock_responses_24h: stats.mock_responses || 0,
        modified_responses_24h: stats.modified_responses || 0,
        forwarded_requests_24h: stats.forwarded_requests || 0,
        not_matched_24h: stats.not_matched || 0,
        errors_24h: (stats as any).errors || 0,
        avg_response_time_ms: Number((stats.avg_response_time || 0).toFixed(2)),
        uptime: process.uptime(),
      });
    } catch (error) {
      console.error('Error fetching stats:', error);
      res.status(500).json({ error: 'Failed to fetch stats' });
    }
  });

  // ============ HEALTH CHECK ============

  app.get('/health', (req, res) => {
    res.json(getHealthStatus());
  });

  // ============ INTERCEPT URLs API ============

  app.get('/api/intercept-urls', (req, res) => {
    try {
      const urls = getInterceptUrls();
      res.json({ data: urls });
    } catch (error) {
      console.error('Error fetching intercept URLs:', error);
      res.status(500).json({ error: 'Failed to fetch URL patterns' });
    }
  });

  app.post('/api/intercept-urls', (req, res) => {
    try {
      const enabled = req.body.enabled !== undefined ? Boolean(req.body.enabled) : true;
      const id = createInterceptUrl(req.body.url_pattern, enabled, req.body.description);
      res.status(201).json({ id, message: 'URL pattern added' });
    } catch (error) {
      console.error('Error adding intercept URL:', error);
      res.status(500).json({ error: 'Failed to add URL pattern' });
    }
  });

  app.put('/api/intercept-urls/:id', (req, res) => {
    try {
      const id = parseInt(req.params.id);
      updateInterceptUrl(id, req.body);
      res.json({ message: 'URL pattern updated' });
    } catch (error) {
      console.error('Error updating intercept URL:', error);
      res.status(500).json({ error: 'Failed to update URL pattern' });
    }
  });

  app.delete('/api/intercept-urls/:id', (req, res) => {
    try {
      const id = parseInt(req.params.id);
      deleteInterceptUrl(id);
      res.json({ message: 'URL pattern deleted' });
    } catch (error) {
      console.error('Error deleting intercept URL:', error);
      res.status(500).json({ error: 'Failed to delete URL pattern' });
    }
  });

  // ============ PAC FILE ENDPOINTS ============

  app.get('/api/ca.crt', (req, res) => {
    if (!ca) {
      res.status(503).json({ error: 'CA certificate is unavailable' });
      return;
    }
    res.setHeader('Content-Type', 'application/x-x509-ca-cert');
    res.setHeader('Content-Disposition', 'attachment; filename="chameleoproxy-ca.crt"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(ca.cert);
  });

  app.get('/api/mobile-setup', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      addresses: getLanAddresses(),
      apiPort: Number(process.env.PORT || 3456),
      proxyPort: Number(process.env.PROXY_PORT || 3457)
    });
  });

  app.get('/api/pac', (req, res) => {
    try {
      if (req.query.target !== undefined && req.query.target !== 'android-emulator') {
        return res.status(400).json({ error: 'Unsupported PAC target' });
      }
      const enabledUrls = getEnabledInterceptUrls();
      const proxyHost = getRequestProxyHost(
        req.query.target === 'android-emulator' ? '10.0.2.2' : req.socket.localAddress,
        Number(process.env.PROXY_PORT || 3457)
      );
      const pacContent = generatePACFile(enabledUrls, proxyHost);
      res.setHeader('Content-Type', 'application/x-ns-proxy-autoconfig');
      res.setHeader('Cache-Control', 'no-store');
      res.send(pacContent);
    } catch (error) {
      console.error('Error generating PAC file:', error);
      res.status(500).json({ error: 'Failed to generate PAC file' });
    }
  });

  app.post('/api/pac/generate', (req, res) => {
    try {
      if (req.query.target !== undefined && req.query.target !== 'android-emulator') {
        return res.status(400).json({ error: 'Unsupported PAC target' });
      }
      const interceptUrls = req.body.intercept_urls || getEnabledInterceptUrls();
      const proxyHost = getRequestProxyHost(
        req.query.target === 'android-emulator' ? '10.0.2.2' : req.socket.localAddress,
        Number(process.env.PROXY_PORT || 3457)
      );
      const pacContent = generatePACFile(interceptUrls, proxyHost);

      res.setHeader('Content-Type', 'application/x-ns-proxy-autoconfig');
      res.setHeader('Cache-Control', 'no-store');
      res.send(pacContent);
    } catch (error) {
      console.error('Error generating PAC file:', error);
      res.status(500).json({ error: 'Failed to generate PAC file' });
    }
  });

  app.post('/api/pac/launch-chrome', (req, res) => {
    try {
      const chromePath = findChromeExecutable();
      if (!chromePath) {
        return res.status(404).json({ error: 'Google Chrome executable not found on this machine.' });
      }

      const port = process.env.PORT || 3456;
      const pacUrl = `http://127.0.0.1:${port}/api/pac`;
      const profileDir = path.join(os.tmpdir(), 'chameleoproxy-chrome-profile');

      const args = [
        `--proxy-pac-url=${pacUrl}`,
        '--ignore-certificate-errors',
        '--allow-insecure-localhost',
        `--user-data-dir=${profileDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        'about:blank'
      ];

      const child = spawn(chromePath, args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: false
      });
      child.unref();

      res.json({
        message: 'Chrome launched with PAC configuration and SSL checks disabled',
        pacUrl,
        profileDir
      });
    } catch (error) {
      console.error('Error launching Chrome:', error);
      res.status(500).json({ error: 'Failed to launch Chrome' });
    }
  });

  // ============ API DOCS ============

  app.get('/api', (req, res) => {
    res.json({
      name: 'ChameleoProxy Mock Server',
      version: '2.0.0',
      endpoints: {
        groups: {
          get: '/api/groups - Get all groups',
          post: '/api/groups - Create group (body: {name, description, enabled, color})',
          put: '/api/groups/:id - Update group',
          delete: '/api/groups/:id - Delete group',
        },
        rules: {
          get: '/api/rules - Get all rules',
          'get/by-group/:groupId': '/api/rules/by-group/:groupId - Get rules for a group',
          post: '/api/rules - Create rule (body: {group_id, name, enabled, priority, intercept_url, matchers, rule_type, ...})',
          put: '/api/rules/:id - Update rule',
          delete: '/api/rules/:id - Delete rule',
        },
        logs: {
          get: '/api/logs - Get logs with optional filters',
          delete: '/api/logs - Delete all stored traffic logs',
          'get/recent': '/api/logs/recent - Get recent logs (default LOG_LIMIT or 300)',
          'get/:action': '/api/logs/:action - Get logs by action (mocked, modified, etc.)',
          'export/json': '/api/logs/export/json - Export as JSON',
          'export/csv': '/api/logs/export/csv - Export as CSV',
        },
        config: {
          get: '/api/config - Get server configuration',
          post: '/api/config/save - Save configuration to file',
        },
        stats: {
          get: '/api/stats - Server statistics (24h)',
        },
        intercept_urls: {
          get: '/api/intercept-urls - Get all intercept URL patterns',
          post: '/api/intercept-urls - Add URL pattern (body: {url_pattern, enabled, description})',
          put: '/api/intercept-urls/:id - Update URL pattern',
          delete: '/api/intercept-urls/:id - Delete URL pattern',
        },
        pac: {
          get: '/api/pac - Generate PAC from enabled URLs (optional target=android-emulator)',
          post: '/api/pac/generate - Generate PAC file with custom data',
        },
        ca: { get: '/api/ca.crt - Download the proxy CA certificate' },
        mobile_setup: { get: '/api/mobile-setup - List LAN interfaces and service ports' },
        health: {
          get: '/health - Health check',
        },
      },
    });
  });
}

function findChromeExecutable(): string | null {
  if (process.platform === 'win32') {
    const candidates = [
      process.env['PROGRAMFILES'] && path.join(process.env['PROGRAMFILES'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
      process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
      process.env['LOCALAPPDATA'] && path.join(process.env['LOCALAPPDATA'], 'Google', 'Chrome', 'Application', 'chrome.exe')
    ].filter(Boolean) as string[];

    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) return candidate;
    }
    return null;
  }

  if (process.platform === 'darwin') {
    const macPath = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
    return fs.existsSync(macPath) ? macPath : null;
  }

  const linuxCandidates = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  for (const candidate of linuxCandidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}
