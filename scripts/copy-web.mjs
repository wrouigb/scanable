#!/usr/bin/env node
/**
 * Copy the static site at repo root into www/ for Capacitor webDir.
 * Keeps node_modules / ios / tooling out of the native bundle.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dest = path.join(root, 'www');

const SKIP_DIRS = new Set([
  'node_modules',
  'www',
  'ios',
  'android',
  'scripts',
  '.git',
  '.cursor',
  'backend', // PHP API deploys to InfinityFree separately
  'vendor', // copied selectively below if present
]);

const SKIP_FILES = new Set([
  'package.json',
  'package-lock.json',
  'capacitor.config.json',
  'capacitor.config.ts',
  '.gitignore',
  'README.md',
  'CAPACITOR.md',
]);

function shouldSkip(name) {
  if (name.startsWith('.')) return true;
  if (SKIP_DIRS.has(name) || SKIP_FILES.has(name)) return true;
  return false;
}

function rimraf(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

function copyRecursive(src, dst) {
  const st = fs.statSync(src);
  if (st.isDirectory()) {
    fs.mkdirSync(dst, { recursive: true });
    for (const entry of fs.readdirSync(src)) {
      if (shouldSkip(entry) && path.resolve(src) === root) continue;
      copyRecursive(path.join(src, entry), path.join(dst, entry));
    }
    return;
  }
  fs.copyFileSync(src, dst);
}

rimraf(dest);
fs.mkdirSync(dest, { recursive: true });

for (const entry of fs.readdirSync(root)) {
  if (shouldSkip(entry)) continue;
  copyRecursive(path.join(root, entry), path.join(dest, entry));
}

// Vendor scripts used by the QR flow
const vendorSrc = path.join(root, 'vendor');
if (fs.existsSync(vendorSrc)) {
  copyRecursive(vendorSrc, path.join(dest, 'vendor'));
}

console.log(`Copied static web assets → ${path.relative(root, dest)}/`);
