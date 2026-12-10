import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, extname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const serverDir = join(__dirname, '..', 'apps', 'server');
const distDir = join(serverDir, 'dist');

function addJsExtensions(dir) {
  const files = readdirSync(dir, { recursive: true });

  for (const file of files) {
    const filePath = `${dir}/${file}`;

    // Skip directories and non-JS/TS files
    if (!file.endsWith('.js') && !file.endsWith('.ts')) continue;

    try {
      let content = readFileSync(filePath, 'utf-8');

      content = content.replace(
        /\b(from\s+|import\s*\(\s*|import\s+)(['"])(\.{1,2}\/[^'"]+)\2/g,
        (fullMatch, prefix, quote, importPath) =>
          extname(importPath) ? fullMatch : `${prefix}${quote}${importPath}.js${quote}`
      );

      writeFileSync(filePath, content);
    } catch (err) {
      console.error(`Error processing ${filePath}:`, err.message);
    }
  }
}

console.log('Adding .js extensions to imports...');
addJsExtensions(distDir);
console.log('Done!');
