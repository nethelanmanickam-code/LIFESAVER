import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const files = [
  'server.js',
  'api/_lib/security.js',
  'api/_lib/store.js',
  'api/donors.js',
  'api/requests.js',
  'api/contact.js',
  'api/admin.js',
  'js/api.js',
  'js/theme.js',
  'js/main.js',
  'js/donors.js',
  'js/registration.js',
  'js/requests.js',
  'js/admin.js'
];

for (const file of files) {
  if (!fs.existsSync(path.resolve(file))) {
    console.error(`Missing required file: ${file}`);
    process.exit(1);
  }
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}

console.log(`Syntax check passed for ${files.length} JavaScript modules.`);
