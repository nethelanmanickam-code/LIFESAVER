import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

// 1. Validate all backend and frontend JavaScript modules
execFileSync(process.execPath, ['scripts/check.mjs'], { stdio: 'inherit' });

// 2. Assemble a clean, allowlisted static output directory for Vercel (dist/)
const outDir = path.resolve('dist');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const publicFiles = [
  'index.html',
  'find-donors.html',
  'register-donor.html',
  'blood-request.html',
  'about.html',
  'contact.html'
];

const publicDirs = [
  'admin',
  'css',
  'js',
  path.join('src', 'assets', 'images')
];

for (const file of publicFiles) {
  const src = path.resolve(file);
  if (!fs.existsSync(src)) {
    console.error(`Missing public HTML file: ${file}`);
    process.exit(1);
  }
  fs.copyFileSync(src, path.join(outDir, file));
}

for (const dir of publicDirs) {
  const src = path.resolve(dir);
  if (!fs.existsSync(src)) {
    console.error(`Missing public asset directory: ${dir}`);
    process.exit(1);
  }
  const dest = path.join(outDir, dir);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(src, dest, { recursive: true });
}

console.log('Static build complete: allowlisted public assets copied to dist/.');
