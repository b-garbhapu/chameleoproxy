import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { runInNewContext } from 'node:vm';
import { once } from 'node:events';
import express from 'express';
import Database from 'better-sqlite3';
import WebSocket from 'ws';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chameleoproxy-db-test-'));
const dbFile = path.join(tmpDir, 'test.db');
const originalWorkingDirectory = process.cwd();
process.env.DB_PATH = dbFile;
process.env.DB_PRUNE_THRESHOLD = '5';
process.env.DB_PRUNE_COUNT = '2';

let dbMod: typeof import('../services/database');
let routesMod: typeof import('../routes/index');
let server: http.Server;
let baseUrl: string;
let ca: { key: string; cert: string };

function findProxy(pac: string, url: string): string {
  const shExpMatch = (value: string, pattern: string) =>
    pattern.endsWith('*') ? value.startsWith(pattern.slice(0, -1)) : value === pattern;
  const findProxyForURL: (url: string, host: string) => string =
    runInNewContext(`${pac}\nFindProxyForURL`, { shExpMatch });
  return findProxyForURL(url, new URL(url).hostname);
}

describe('database & REST API routes', () => {
  before(async () => {
    dbMod = await import('../services/database');
    routesMod = await import('../routes/index');
    const { loadCertificateAuthority } = await import('../services/ca');
    ca = await loadCertificateAuthority(path.join(tmpDir, 'ca.json'));
    await dbMod.initDatabase();
    process.chdir(tmpDir);

    const app = express();
    app.use(express.json());
    routesMod.setupRoutes(app, ca);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
    const { setupWebSocket } = await import('../services/websocket');
    setupWebSocket(server);
  });

  it('serves the public CA certificate without its private key', async () => {
    const res = await fetch(`${baseUrl}/api/ca.crt`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /application\/x-x509-ca-cert/);
    assert.equal(await res.text(), ca.cert);
  });

  it('returns mobile setup ports and a loopback PAC for local requests', async () => {
    const infoRes = await fetch(`${baseUrl}/api/mobile-setup`);
    const info = await infoRes.json() as { addresses: unknown[]; proxyPort: number };
    assert.ok(Array.isArray(info.addresses));
    const pac = await fetch(`${baseUrl}/api/pac`, { headers: { Host: 'untrusted.example' } });
    assert.match(await pac.text(), new RegExp(`PROXY 127\\.0\\.0\\.1:${info.proxyPort}; DIRECT`));
  });

  it('generates current desktop and Android emulator PACs from the same stored URLs without writing a file', async () => {
    const request = (pathname: string, method: string, body?: object) => fetch(`${baseUrl}${pathname}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body && { body: JSON.stringify(body) })
    });
    const pattern = 'https://mobile.example.test/*';
    const created = await request('/api/intercept-urls', 'POST', { url_pattern: pattern, enabled: true });
    assert.equal(created.status, 201);
    const { id } = await created.json() as { id: number };

    const desktop = await fetch(`${baseUrl}/api/pac`);
    const emulator = await fetch(`${baseUrl}/api/pac?target=android-emulator`);
    assert.equal(desktop.status, 200);
    assert.match(desktop.headers.get('content-type') || '', /application\/x-ns-proxy-autoconfig/);
    assert.equal(desktop.headers.get('cache-control'), 'no-store');
    assert.equal(emulator.headers.get('cache-control'), 'no-store');
    const desktopPac = await desktop.text();
    const emulatorPac = await emulator.text();
    assert.ok(desktopPac.includes(`PROXY 127.0.0.1:${process.env.PROXY_PORT || 3457}; DIRECT`));
    assert.ok(emulatorPac.includes(`PROXY 10.0.2.2:${process.env.PROXY_PORT || 3457}; DIRECT`));
    assert.ok(desktopPac.includes(pattern));
    assert.ok(emulatorPac.includes(pattern));
    const matchedUrl = 'https://mobile.example.test/orders';
    const otherUrl = 'https://other.example.test/orders';
    const port = process.env.PROXY_PORT || 3457;
    assert.equal(findProxy(desktopPac, matchedUrl), `PROXY 127.0.0.1:${port}; DIRECT`);
    assert.equal(findProxy(emulatorPac, matchedUrl), `PROXY 10.0.2.2:${port}; DIRECT`);
    assert.equal(findProxy(desktopPac, otherUrl), 'DIRECT');
    assert.equal(findProxy(emulatorPac, otherUrl), 'DIRECT');

    assert.equal((await request(`/api/intercept-urls/${id}`, 'PUT', { enabled: false })).status, 200);
    const disabledPac = await (await fetch(`${baseUrl}/api/pac?target=android-emulator`)).text();
    assert.equal(findProxy(disabledPac, matchedUrl), 'DIRECT');
    assert.equal((await request(`/api/intercept-urls/${id}`, 'PUT', { enabled: true })).status, 200);
    const enabledPac = await (await fetch(`${baseUrl}/api/pac`)).text();
    assert.equal(findProxy(enabledPac, matchedUrl), `PROXY 127.0.0.1:${port}; DIRECT`);
    assert.equal((await request(`/api/intercept-urls/${id}`, 'PUT', { url_pattern: 'https://new.example.test/*' })).status, 200);
    const changedPac = await (await fetch(`${baseUrl}/api/pac?target=android-emulator`)).text();
    assert.equal(findProxy(changedPac, matchedUrl), 'DIRECT');
    assert.equal(findProxy(changedPac, 'https://new.example.test/path'), `PROXY 10.0.2.2:${port}; DIRECT`);
    assert.equal((await request(`/api/intercept-urls/${id}`, 'DELETE')).status, 200);
    const deletedPac = await (await fetch(`${baseUrl}/api/pac`)).text();
    assert.equal(findProxy(deletedPac, 'https://new.example.test/path'), 'DIRECT');
    assert.equal(fs.existsSync(path.join(tmpDir, 'proxy.pac')), false);
  });

  it('uses the configured proxy port for desktop and emulator PACs', async () => {
    const previousPort = process.env.PROXY_PORT;
    process.env.PROXY_PORT = '45678';
    try {
      const desktop = await fetch(`${baseUrl}/api/pac?v=1`);
      const emulator = await fetch(`${baseUrl}/api/pac?target=android-emulator`);
      assert.equal(desktop.status, 200);
      assert.equal(emulator.status, 200);
      assert.ok((await desktop.text()).includes('PROXY 127.0.0.1:45678; DIRECT'));
      assert.ok((await emulator.text()).includes('PROXY 10.0.2.2:45678; DIRECT'));
    } finally {
      if (previousPort === undefined) delete process.env.PROXY_PORT;
      else process.env.PROXY_PORT = previousPort;
    }
  });

  it('supports the emulator target for custom PAC generation and rejects unsupported targets', async () => {
    const custom = await fetch(`${baseUrl}/api/pac/generate?target=android-emulator`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intercept_urls: [{ id: 1, enabled: true, url_pattern: 'https://custom.test/*' }] })
    });
    const content = await custom.text();
    assert.equal(custom.status, 200);
    assert.ok(content.includes(`PROXY 10.0.2.2:${process.env.PROXY_PORT || 3457}; DIRECT`));
    assert.ok(content.includes('https://custom.test/*'));
    assert.equal(findProxy(content, 'https://custom.test/path'), `PROXY 10.0.2.2:${process.env.PROXY_PORT || 3457}; DIRECT`);
    assert.equal(findProxy(content, 'https://other.test/path'), 'DIRECT');
    assert.ok(!(await (await fetch(`${baseUrl}/api/pac`)).text()).includes('https://custom.test/*'));
    assert.equal((await fetch(`${baseUrl}/api/pac?target=invalid`)).status, 400);
    assert.equal((await fetch(`${baseUrl}/api/pac?target=android-emulator&target=invalid`)).status, 400);
    assert.equal((await fetch(`${baseUrl}/api/pac/generate?target=invalid`, { method: 'POST' })).status, 400);
  });

  it('serves a PAC pointing at the LAN interface used to reach the API', async (t) => {
    const { getLanAddresses } = await import('../services/network');
    const address = getLanAddresses()[0]?.address;
    if (!address) {
      t.skip('No LAN IPv4 interface available');
      return;
    }
    const app = express();
    routesMod.setupRoutes(app, ca);
    const lanServer = await new Promise<http.Server>((resolve) => {
      const listening = app.listen(0, '0.0.0.0', () => resolve(listening));
    });
    try {
      const port = (lanServer.address() as { port: number }).port;
      const response = await fetch(`http://${address}:${port}/api/pac`, { signal: AbortSignal.timeout(5000) });
      assert.equal(response.status, 200);
      assert.ok((await response.text()).includes(`PROXY ${address}:${process.env.PROXY_PORT || 3457}; DIRECT`));
    } finally {
      await new Promise<void>((resolve) => lanServer.close(() => resolve()));
    }
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    dbMod?.closeDatabase();
    process.chdir(originalWorkingDirectory);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('rejects creating a rule without group_id (400)', async () => {
    const res = await fetch(`${baseUrl}/api/rules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'No Group Rule',
        intercept_url: 'https://example.com/*',
        rule_type: 'mock'
      })
    });
    assert.equal(res.status, 400);
  });

  it('blocks deleting a group that still has rules (409) and allows after rule deletion', async () => {
    const gRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'TempGroup', description: 'test' })
    });
    assert.equal(gRes.status, 201);
    const { id: groupId } = (await gRes.json()) as { id: number };

    const rRes = await fetch(`${baseUrl}/api/rules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        group_id: groupId,
        name: 'Rule Inside Group',
        intercept_url: 'https://example.com/*',
        rule_type: 'mock'
      })
    });
    assert.equal(rRes.status, 201);
    const { id: ruleId } = (await rRes.json()) as { id: number };

    const delGroupConflict = await fetch(`${baseUrl}/api/groups/${groupId}`, { method: 'DELETE' });
    assert.equal(delGroupConflict.status, 409);

    const delRule = await fetch(`${baseUrl}/api/rules/${ruleId}`, { method: 'DELETE' });
    assert.equal(delRule.status, 200);

    const delGroupOk = await fetch(`${baseUrl}/api/groups/${groupId}`, { method: 'DELETE' });
    assert.equal(delGroupOk.status, 200);
    assert.equal(fs.existsSync(path.join(tmpDir, 'proxy.pac')), false);
  });

  it('exports and imports groups and rules with ID remapping', async () => {
    const gRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'ExportGroup', color: '#10b981' })
    });
    const { id: groupId } = (await gRes.json()) as { id: number };

    await fetch(`${baseUrl}/api/rules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        group_id: groupId,
        name: 'Exported Mock',
        intercept_url: 'https://export.test/*',
        rule_type: 'mock',
        matchers: { responseStatus: { operator: '==', value: '500' } },
        response_config: { contentType: 'application/json' }
      })
    });

    const expRes = await fetch(`${baseUrl}/api/export?groupId=${groupId}`);
    assert.equal(expRes.status, 200);
    const bundle = (await expRes.json()) as any;
    assert.equal(bundle.app, 'ChameleoProxy');
    assert.equal(bundle.groups.length, 1);
    assert.equal(bundle.rules.length, 1);

    // Import into a brand-new group name with arbitrary old IDs
    const impRes = await fetch(`${baseUrl}/api/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        groups: [{ id: 9999, name: 'ImportedGroup', color: '#f59e0b' }],
        rules: [
          {
            id: 8888,
            group_id: 9999,
            name: 'Imported Rule',
            intercept_url: 'https://import.test/*',
            rule_type: 'mock',
            matchers: { responseStatus: { operator: '==', value: '404' } }
          }
        ]
      })
    });
    assert.equal(impRes.status, 201);
    const impJson = (await impRes.json()) as any;
    assert.equal(impJson.groupsCreated, 1);
    assert.equal(impJson.rulesCreated, 1);
  });

  it('trims large log bodies, filters modified_unchanged/q, and prunes old logs', () => {
    const longBody = 'x'.repeat(5000);
    const trimmed = dbMod.trimLogBodies({ response_body: longBody }, 100);
    assert.equal(trimmed.response_body?.length, 100);
    assert.equal(trimmed.response_body_length, 5000);
    assert.equal(trimmed.response_body_truncated, true);

    dbMod.deleteLogs();
    for (let i = 1; i <= 6; i++) {
      dbMod.addLog({
        request_id: `req-${i}`,
        method: i === 6 ? 'POST' : 'GET',
        url: `https://logs.test/item/${i}`,
        headers: {},
        query_params: {},
        response_status: 200,
        response_body: i === 6 ? '{"needle":"found_me"}' : 'unchanged',
        original_response_body: i === 5 ? 'unchanged' : undefined,
        action_taken: i === 5 ? 'modified' : 'mocked',
        matchers_matched: []
      });
    }

    // Threshold is 5, pruneCount is 2 -> 6th insert triggers pruning of 2 rows -> 4 left
    const allRemaining = dbMod.getRecentLogs(20);
    assert.equal(allRemaining.length, 4);

    const unchangedLogs = dbMod.getLogsByFilter({ action: 'modified_unchanged' });
    assert.equal(unchangedLogs.length, 1);
    assert.equal(unchangedLogs[0].request_id, 'req-5');

    const searched = dbMod.getLogsByFilter({ q: 'found_me' });
    assert.equal(searched.length, 1);
    assert.equal(searched[0].request_id, 'req-6');
  });

  it('migrates existing logs without losing them and records rule type snapshots', async () => {
    dbMod.deleteLogs();
    dbMod.addLog({
      request_id: 'legacy', method: 'GET', url: 'https://logs.test/legacy',
      headers: {}, query_params: {}, action_taken: 'mocked', matchers_matched: []
    });
    dbMod.closeDatabase();
    const legacy = new Database(dbFile);
    legacy.exec('ALTER TABLE logs DROP COLUMN rule_type');
    legacy.close();
    await dbMod.initDatabase();
    assert.equal(dbMod.getRecentLogs(10)[0].request_id, 'legacy');
    assert.equal(dbMod.getRecentLogs(10)[0].rule_type, null);
    dbMod.addLog({
      request_id: 'redirect', method: 'GET', url: 'https://logs.test/redirect',
      headers: {}, query_params: {}, action_taken: 'mocked', rule_type: 'redirect', matchers_matched: []
    });
    assert.equal(dbMod.getRecentLogs(10)[0].rule_type, 'redirect');
  });

  it('searches request and response data and combines method and action filters', async () => {
    dbMod.deleteLogs();
    dbMod.addLog({
      request_id: 'redirect-search', method: 'GET', url: 'https://logs.test/redirect',
      headers: { 'x-request': 'request-needle' }, body: 'request-body-needle',
      query_params: { key: 'query-needle' }, response_headers: { location: 'response-header-needle' },
      response_body: 'x'.repeat(5000) + 'response-body-needle',
      response_status: 302, action_taken: 'mocked', rule_type: 'redirect', matchers_matched: []
    });
    dbMod.addLog({
      request_id: 'mock-search', method: 'POST', url: 'https://logs.test/mock',
      headers: { 'x-request': 'request-needle' }, query_params: {},
      action_taken: 'mocked', rule_type: 'mock', matchers_matched: []
    });
    for (const q of ['request-needle', 'request-body-needle', 'query-needle', 'response-header-needle', 'response-body-needle']) {
      const res = await fetch(`${baseUrl}/api/logs?${new URLSearchParams({ q, method: 'GET', displayAction: 'redirect' })}`);
      const data = await res.json() as { data: Array<{ request_id: string }> };
      assert.deepEqual(data.data.map(log => log.request_id), ['redirect-search'], q);
    }
    assert.deepEqual(dbMod.getLogsByFilter({ displayAction: 'mocked' }).map(log => log.request_id), ['mock-search']);
    assert.deepEqual(dbMod.getLogsByFilter({ method: 'POST', displayAction: 'redirect' }), []);
    assert.equal(dbMod.getStatsForPeriod('2000-01-01', '2100-01-01').mock_responses, 1);
    const samePrefix = 'x'.repeat(5000);
    const trimmed = dbMod.trimLogBodies({ action_taken: 'modified', original_response_body: samePrefix + 'a', response_body: samePrefix + 'b' }, 100);
    assert.equal(trimmed.is_modified_unchanged, false);
  });

  it('filters matched rules across types, including legacy logs, when searching', async () => {
    const previousThreshold = process.env.DB_PRUNE_THRESHOLD;
    process.env.DB_PRUNE_THRESHOLD = '100';
    try {
      dbMod.deleteLogs();
      const entries = [
        { request_id: 'mock', rule_type: 'mock', action_taken: 'mocked' },
        { request_id: 'modified', rule_type: 'modify', action_taken: 'modified' },
        { request_id: 'unchanged', rule_type: 'modify', action_taken: 'modified', original_response_body: 'same', response_body: 'same' },
        { request_id: 'delay', rule_type: 'delay', action_taken: 'intercepted_no_action' },
        { request_id: 'variable', rule_type: 'variable_delay', action_taken: 'intercepted_no_action' },
        { request_id: 'redirect', rule_type: 'redirect', action_taken: 'mocked' },
        { request_id: 'timeout', rule_type: 'timeout', action_taken: 'mocked' },
        { request_id: 'legacy-mock', action_taken: 'mocked' },
        { request_id: 'legacy-delay', action_taken: 'intercepted_no_action', rule_name: 'Old delay rule' },
        { request_id: 'unmatched', action_taken: 'intercepted_no_action' },
        { request_id: 'forwarded', action_taken: 'not_intercepted' }
      ] as const;
      for (const entry of entries) {
        dbMod.addLog({
          method: entry.request_id === 'redirect' ? 'POST' : 'GET',
          url: 'https://logs.test/needle', headers: {}, query_params: {}, matchers_matched: [],
          ...entry
        });
      }
      const params = new URLSearchParams({ q: 'needle', method: 'GET', displayAction: 'matched' });
      const response = await fetch(`${baseUrl}/api/logs?${params}`);
      assert.equal(response.status, 200);
      const { data } = await response.json() as { data: Array<{ request_id: string }> };
      assert.deepEqual(data.map(log => log.request_id).sort(), [
        'delay', 'legacy-delay', 'legacy-mock', 'mock', 'modified', 'timeout', 'unchanged', 'variable'
      ]);
      assert.deepEqual(dbMod.getLogsByFilter({ displayAction: 'intercepted_no_action' }).map(log => log.request_id), ['unmatched']);
      assert.deepEqual(dbMod.getLogsByFilter({ displayAction: 'matched', method: 'POST' }).map(log => log.request_id), ['redirect']);
    } finally {
      if (previousThreshold === undefined) delete process.env.DB_PRUNE_THRESHOLD;
      else process.env.DB_PRUNE_THRESHOLD = previousThreshold;
    }
  });

  it('deletes only traffic logs and notifies connected dashboards', { timeout: 10000 }, async () => {
    dbMod.deleteLogs();
    const groupId = dbMod.createGroup('Clear test group', 'preserve');
    const ruleId = dbMod.createRule({
      group_id: groupId, name: 'Clear test rule', enabled: true, priority: 100,
      intercept_url: 'https://clear.test/*', matchers: {}, rule_type: 'mock'
    });
    const interceptId = dbMod.createInterceptUrl('https://clear.test/*', true, 'preserve');
    const addTestLog = (requestId: string) => dbMod.addLog({
      request_id: requestId, method: 'GET', url: 'https://clear.test/needle',
      headers: {}, query_params: {}, action_taken: 'not_intercepted', matchers_matched: []
    });
    addTestLog('clear-first');
    const lastId = addTestLog('clear-second');
    const sockets = [new WebSocket(baseUrl.replace('http:', 'ws:') + '/ws'), new WebSocket(baseUrl.replace('http:', 'ws:') + '/ws')];
    try {
      await Promise.all(sockets.map(socket => once(socket, 'open')));
      const notifications = sockets.map(socket => new Promise<number>((resolve) => {
        socket.on('message', function onMessage(data) {
          const message = JSON.parse(data.toString()) as { type: string; data?: { deleteThroughId: number } };
          if (message.type === 'traffic_clear' && message.data) {
            socket.off('message', onMessage);
            assert.deepEqual(message.data, { deleteThroughId: lastId });
            resolve(message.data.deleteThroughId);
          }
        });
      }));

      const response = await fetch(`${baseUrl}/api/logs`, { method: 'DELETE' });
      assert.equal(response.status, 200);
      const result = await response.json() as { deletedCount: number; deleteThroughId: number };
      assert.deepEqual(result, { deletedCount: 2, deleteThroughId: lastId });
      assert.deepEqual(await Promise.all(notifications), [lastId, lastId]);
      assert.deepEqual(dbMod.getRecentLogs(), []);
      assert.deepEqual(dbMod.getLogsByFilter({ q: 'needle' }), []);
      assert.ok(dbMod.getGroups().some(group => group.id === groupId));
      assert.ok(dbMod.getRules().some(rule => rule.id === ruleId));
      assert.ok(dbMod.getInterceptUrls().some(entry => entry.id === interceptId));

      const newId = addTestLog('clear-after');
      assert.ok(newId > result.deleteThroughId);
      assert.deepEqual(dbMod.getRecentLogs().map(log => log.request_id), ['clear-after']);
    } finally {
      await Promise.all(sockets.map(async socket => {
        if (socket.readyState === WebSocket.CLOSED) return;
        const closed = once(socket, 'close');
        socket.close();
        await closed;
      }));
      dbMod.deleteRule(ruleId);
      dbMod.deleteGroup(groupId);
      dbMod.deleteInterceptUrl(interceptId);
    }
  });

  it('loads 300 recent entries by default over HTTP and WebSocket', { timeout: 10000 }, async () => {
    const previousThreshold = process.env.DB_PRUNE_THRESHOLD;
    const previousLimit = process.env.LOG_LIMIT;
    process.env.DB_PRUNE_THRESHOLD = '1000';
    delete process.env.LOG_LIMIT;
    dbMod.deleteLogs();
    try {
      for (let i = 0; i < 301; i++) {
        dbMod.addLog({
          request_id: `limit-${i}`, method: 'GET', url: 'https://limit.test/',
          headers: {}, query_params: {}, action_taken: 'not_intercepted', matchers_matched: []
        });
      }
      const response = await fetch(`${baseUrl}/api/logs/recent`);
      const { data } = await response.json() as { data: Array<{ request_id: string }> };
      assert.equal(data.length, 300);
      assert.equal(data[0].request_id, 'limit-300');
      assert.equal(data[299].request_id, 'limit-1');

      const socket = new WebSocket(baseUrl.replace('http:', 'ws:') + '/ws');
      try {
        const messages = await new Promise<Array<{ type: string; data: unknown[]; limit?: number }>>(resolve => {
          const received: Array<{ type: string; data: unknown[]; limit?: number }> = [];
          socket.on('message', raw => {
            const message = JSON.parse(raw.toString()) as { type: string; data: unknown[]; limit?: number };
            if (message.type === 'init' || message.type === 'console_init') received.push(message);
            if (received.length === 2) resolve(received);
          });
        });
        const initial = messages.find(message => message.type === 'init');
        const consoleInitial = messages.find(message => message.type === 'console_init');
        assert.ok(initial);
        assert.equal(initial.type, 'init');
        assert.equal(initial.data.length, 300);
        assert.equal(consoleInitial?.limit, 500);
      } finally {
        const closed = once(socket, 'close');
        socket.close();
        await closed;
      }
    } finally {
      dbMod.deleteLogs();
      if (previousThreshold === undefined) delete process.env.DB_PRUNE_THRESHOLD;
      else process.env.DB_PRUNE_THRESHOLD = previousThreshold;
      if (previousLimit === undefined) delete process.env.LOG_LIMIT;
      else process.env.LOG_LIMIT = previousLimit;
    }
  });
});
