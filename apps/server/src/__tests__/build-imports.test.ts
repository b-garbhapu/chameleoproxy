import { it } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

it('adds extensions to nested relative imports without changing existing extensions', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chameleoproxy-build-test-'));
  try {
    const scriptsDir = path.join(tmpDir, 'scripts');
    const distDir = path.join(tmpDir, 'apps', 'server', 'dist', 'routes');
    fs.mkdirSync(scriptsDir, { recursive: true });
    fs.mkdirSync(distDir, { recursive: true });
    fs.writeFileSync(path.join(tmpDir, 'package.json'), '{"type":"module"}');
    const script = path.join(scriptsDir, 'add-js-extensions.js');
    fs.copyFileSync(fileURLToPath(new URL('../../../../scripts/add-js-extensions.js', import.meta.url)), script);
    const output = path.join(distDir, 'index.js');
    fs.writeFileSync(output, [
      "import { a } from './services/ca';",
      'import { b } from "../services/database";',
      "import { c } from './existing.js';",
      "import data from './config.json';",
      "import './services/setup';",
      "const db = import('../services/database');",
      "import path from 'node:path';"
    ].join('\n'));

    for (let i = 0; i < 2; i++) {
      const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(fs.readFileSync(output, 'utf8'), [
        "import { a } from './services/ca.js';",
        'import { b } from "../services/database.js";',
        "import { c } from './existing.js';",
        "import data from './config.json';",
        "import './services/setup.js';",
        "const db = import('../services/database.js');",
        "import path from 'node:path';"
      ].join('\n'));
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
