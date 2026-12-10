import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chameleoproxy-db-test-'));
const dbFile = path.join(tmpDir, 'test.db');
process.env.DB_PATH = dbFile;
process.env.DB_PRUNE_THRESHOLD = '5';
process.env.DB_PRUNE_COUNT = '2';

let dbMod: typeof import('../services/database');
let routesMod: typeof import('../routes/index');
let server: http.Server;
let baseUrl: string;

describe('database & REST API routes', () => {
  before(async () => {
    dbMod = await import('../services/database');
    routesMod = await import('../routes/index');
    await dbMod.initDatabase();

    const app = express();
    app.use(express.json());
    routesMod.setupRoutes(app);

    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    dbMod?.closeDatabase();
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

    dbMod.clearLogs();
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
});
