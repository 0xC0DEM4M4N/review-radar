/**
 * Post-build script: copies public/_headers to dist/_headers.
 * CSP uses 'unsafe-inline' for scripts to support Next.js static export
 * without maintaining per-page inline-script hashes.
 */

const fs = require('fs');
const path = require('path');

const PUBLIC_HEADERS = path.join(__dirname, '..', 'public', '_headers');
const DIST_DIR = path.join(__dirname, '..', 'dist');
const DIST_HEADERS = path.join(DIST_DIR, '_headers');

function main() {
  if (!fs.existsSync(DIST_DIR)) {
    console.error('dist/ directory not found. Run `next build` first.');
    process.exit(1);
  }

  if (!fs.existsSync(PUBLIC_HEADERS)) {
    console.error('public/_headers not found.');
    process.exit(1);
  }

  fs.copyFileSync(PUBLIC_HEADERS, DIST_HEADERS);
  console.log(`Copied ${PUBLIC_HEADERS} -> ${DIST_HEADERS}`);
}

main();
