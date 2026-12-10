import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadCertificateAuthority } from '../services/ca';
import { getRequestProxyHost } from '../services/network';

describe('mobile setup', () => {
  it('persists one valid CA across restarts and concurrent initializations', async () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'chameleoproxy-ca-test-'));
    try {
      const file = path.join(directory, 'ca.json');
      const [first, concurrent] = await Promise.all([
        loadCertificateAuthority(file),
        loadCertificateAuthority(file)
      ]);
      assert.deepEqual(concurrent, first);
      assert.deepEqual(await loadCertificateAuthority(file), first);
      assert.match(first.cert, /BEGIN CERTIFICATE/);
      fs.writeFileSync(file, JSON.stringify({ key: first.cert, cert: first.cert }));
      await assert.rejects(loadCertificateAuthority(file));
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it('uses the receiving IPv4 interface rather than a caller-controlled host', () => {
    assert.equal(getRequestProxyHost('::ffff:192.168.1.25', 3457), '192.168.1.25:3457');
    assert.equal(getRequestProxyHost('127.0.0.1', 1234), '127.0.0.1:1234');
    assert.equal(getRequestProxyHost('::1', 3457), '127.0.0.1:3457');
  });
});
