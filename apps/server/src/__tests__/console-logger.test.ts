import { it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

it('loads the configured console limit before initializing the logger', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chameleoproxy-console-test-'));
  try {
    fs.writeFileSync(path.join(tmpDir, '.env'), 'CONSOLE_LOG_BUFFER=3\n');
    const srcDir = fileURLToPath(new URL('../', import.meta.url));
    const loadEnv = pathToFileURL(path.join(srcDir, 'load-env.ts')).href;
    const logger = pathToFileURL(path.join(srcDir, 'services', 'console-logger.ts')).href;
    const tsx = pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href;
    const code = `
      import ${JSON.stringify(loadEnv)};
      import { initConsoleLogger, getConsoleBuffer, getConsoleBufferLimit } from ${JSON.stringify(logger)};
      console.log = () => {};
      initConsoleLogger();
      for (let i = 1; i <= 4; i++) console.log('entry-' + i);
      process.stdout.write(JSON.stringify({ limit: getConsoleBufferLimit(), messages: getConsoleBuffer().map(entry => entry.message) }));
    `;
    const env = { ...process.env };
    delete env.CONSOLE_LOG_BUFFER;
    const result = spawnSync(process.execPath, ['--import', tsx, '--input-type=module', '--eval', code], {
      cwd: tmpDir,
      env,
      encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { limit: 3, messages: ['entry-2', 'entry-3', 'entry-4'] });
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
