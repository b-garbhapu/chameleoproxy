import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chameleoproxy-e2e-'));
process.env.DB_PATH = path.join(tmpDir, 'e2e.db');

let dbMod: typeof import('../services/database');
let appMod: typeof import('../app');
let upstreamServer: http.Server;
let upstreamPort: number;
let proxyServer: Awaited<ReturnType<typeof import('../app')['startProxyServer']>>;
let proxyPort: number;
let upstreamHits = 0;

function sendViaProxy(
  targetPath: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {}
): Promise<{ statusCode: number; headers: http.IncomingHttpHeaders; body: string }> {
  const targetUrl = `http://127.0.0.1:${upstreamPort}${targetPath}`;
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: proxyPort,
        path: targetUrl,
        method: options.method || 'GET',
        headers: {
          host: `127.0.0.1:${upstreamPort}`,
          ...(options.headers || {})
        }
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          resolve({
            statusCode: res.statusCode || 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf8')
          });
        });
      }
    );
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

describe('ChameleoProxyEngine end-to-end interception', () => {
  before(async () => {
    dbMod = await import('../services/database');
    appMod = await import('../app');
    await dbMod.initDatabase();

    upstreamServer = http.createServer((req, res) => {
      upstreamHits++;
      if (req.url?.startsWith('/fail-500')) {
        res.writeHead(500, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ error: 'upstream_down' }));
        return;
      }
      if (req.url?.startsWith('/ok-200')) {
        res.writeHead(200, { 'content-type': 'application/json', 'x-upstream': 'yes' });
        res.end(JSON.stringify({ ok: true, source: 'upstream' }));
        return;
      }
      if (req.url?.startsWith('/modify-me')) {
        res.writeHead(200, { 'content-type': 'application/json', 'x-remove': 'secret' });
        res.end(JSON.stringify({ user: { role: 'user' } }));
        return;
      }
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('default upstream');
    });

    await new Promise<void>((resolve) => {
      upstreamServer.listen(0, '127.0.0.1', () => {
        upstreamPort = (upstreamServer.address() as { port: number }).port;
        resolve();
      });
    });

    proxyServer = await appMod.startProxyServer(0, '127.0.0.1');
    proxyPort = proxyServer.port;

    const defaultGroup = dbMod.getGroups()[0];

    // 1. Fast-path mock rule (no response criteria)
    dbMod.createRule({
      group_id: defaultGroup.id,
      name: 'Fast Mock',
      enabled: true,
      priority: 100,
      method: 'GET',
      intercept_url: `http://127.0.0.1:${upstreamPort}/fast-mock*`,
      matchers: {},
      rule_type: 'mock',
      mock_response_status: 201,
      mock_response_body: JSON.stringify({ mocked: true, q: '{{request.query.x}}' }),
      mock_response_headers: [{ name: 'x-mocked', value: 'true' }],
      response_config: { contentType: 'application/json' }
    });

    // 2. Conditional mock rule (only fires when upstream returns 500)
    dbMod.createRule({
      group_id: defaultGroup.id,
      name: 'Fallback on 500',
      enabled: true,
      priority: 100,
      method: 'GET',
      intercept_url: `http://127.0.0.1:${upstreamPort}/*-fallback`,
      matchers: { responseStatus: { operator: '==', value: '500' } },
      rule_type: 'mock',
      mock_response_status: 200,
      mock_response_body: JSON.stringify({ fallback: true }),
      response_config: { contentType: 'application/json' }
    });

    // 3. Conditional modify rule (status 200 + JSONPath + header modification)
    dbMod.createRule({
      group_id: defaultGroup.id,
      name: 'Patch Role & Headers',
      enabled: true,
      priority: 100,
      method: 'GET',
      intercept_url: `http://127.0.0.1:${upstreamPort}/modify-me`,
      matchers: {
        responseStatus: { operator: '==', value: '200' },
        responseBodyMatchers: [{ target: 'body.json', path: '$.user.role', operator: '==', value: 'user' }]
      },
      rule_type: 'modify',
      response_config: {
        format: 'json',
        modifications: [{ path: '$.user.role', operation: 'set', value: 'admin' }],
        headerModifications: [
          { name: 'x-patched', operation: 'set', value: 'yes' },
          { name: 'x-remove', operation: 'delete', value: '' }
        ]
      }
    });
  });

  after(async () => {
    await proxyServer?.stop();
    await new Promise<void>((resolve) => upstreamServer.close(() => resolve()));
    dbMod?.closeDatabase();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('returns fast-path mock without hitting upstream', async () => {
    const hitsBefore = upstreamHits;
    const res = await sendViaProxy('/fast-mock?x=42');
    assert.equal(upstreamHits, hitsBefore);
    assert.equal(res.statusCode, 201);
    assert.equal(res.headers['x-mocked'], 'true');
    assert.deepEqual(JSON.parse(res.body), { mocked: true, q: '42' });
  });

  it('forwards conditional mock rule to upstream and only mocks when status == 500', async () => {
    // Upstream returns 200 -> passes through
    const okRes = await sendViaProxy('/ok-200-fallback');
    assert.equal(okRes.statusCode, 200);
    assert.deepEqual(JSON.parse(okRes.body), { ok: true, source: 'upstream' });

    // Upstream returns 500 -> overridden by fallback mock
    const failRes = await sendViaProxy('/fail-500-fallback');
    assert.equal(failRes.statusCode, 200);
    assert.deepEqual(JSON.parse(failRes.body), { fallback: true });
  });

  it('applies conditional modify rule to body and headers after upstream responds', async () => {
    const res = await sendViaProxy('/modify-me');
    assert.equal(res.statusCode, 200);
    assert.equal(res.headers['x-patched'], 'yes');
    assert.equal(res.headers['x-remove'], undefined);
    assert.deepEqual(JSON.parse(res.body), { user: { role: 'admin' } });
  });
});
