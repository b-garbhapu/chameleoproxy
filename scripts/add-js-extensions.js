import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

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

      // Replace relative imports without .js extension (both ./ and ../)
      // Match: from './path' or from '../path' where path doesn't end with .js
      content = content.replace(
        /from\s+['"](\.{1,2})\/([^'"\/]+)['"]/g,
        (fullMatch, prefix, pathPart, quote) => {
          const newPath = `${prefix}/${pathPart}.js`;
          return `from '${newPath}'`;
        }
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
