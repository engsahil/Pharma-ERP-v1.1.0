import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();
const sourceFiles = [];
function walk(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) walk(path);
    else if (/\.(tsx?|css|html|svg|json)$/.test(entry.name)) sourceFiles.push(path);
  }
}
for (const directory of ['src', 'public']) walk(join(root, directory));
sourceFiles.push(join(root, 'index.html'));

const forbidden = [
  ['browser persistent storage', /\b(?:localStorage|sessionStorage|indexedDB)\b|document\.cookie/i],
  ['network API client', /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|axios/i],
  ['service worker', /\bserviceWorker\b|navigator\.serviceWorker/i],
  ['authentication password field', /\btype=["']password["']|PasswordInput/i],
  ['unsupported image priority prop', /fetchPriority/i],
];
const availabilityFile = join(root, 'src', 'availability.ts');
const findings = [];
for (const file of sourceFiles) {
  const text = readFileSync(file, 'utf8');
  const isAvailabilityProbe = file === availabilityFile;
  for (const [label, pattern] of forbidden) {
    if (label === 'network API client' && isAvailabilityProbe) {
      if (/XMLHttpRequest|WebSocket|sendBeacon|axios/i.test(text)) findings.push(`${relative(root, file)}: ${label}`);
      continue;
    }
    if (pattern.test(text)) findings.push(`${relative(root, file)}: ${label}`);
  }
}
assert.deepEqual(findings, [], `Prohibited frontend dependencies found:\n${findings.join('\n')}`);

const availabilitySource = readFileSync(availabilityFile, 'utf8');
assert.match(availabilitySource, /method:\s*['"]HEAD['"]/, 'Availability check must use a lightweight HEAD request');
assert.match(availabilitySource, /cache:\s*['"]no-store['"]/, 'Availability check must bypass browser caching');

const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
assert.deepEqual(vercel.rewrites, [
  { source: '/app', destination: '/index.html' },
  { source: '/app/:path*', destination: '/index.html' },
]);
const noStoreRoutes = new Set(vercel.headers
  .filter((route) => route.headers.some((header) => header.key === 'Cache-Control' && /no-store/.test(header.value)))
  .map((route) => route.source));
for (const route of ['/', '/index.html', '/app', '/app/:path*']) {
  assert.ok(noStoreRoutes.has(route), `Missing no-store header for ${route}`);
}

const assetPattern = /(?:src|href)=["'](\/(?:images\/|logo\.svg)[^"']*)["']/g;
const assets = new Set();
for (const file of sourceFiles) {
  const text = readFileSync(file, 'utf8');
  for (const match of text.matchAll(assetPattern)) assets.add(match[1]);
}
for (const asset of assets) assert.ok(existsSync(join(root, 'public', asset)), `Missing local asset: ${asset}`);

console.log(JSON.stringify({
  status: 'passed',
  scannedFiles: sourceFiles.length,
  localAssets: [...assets].sort(),
  rewrites: vercel.rewrites,
  prohibitedPatterns: forbidden.map(([label]) => label),
}, null, 2));
