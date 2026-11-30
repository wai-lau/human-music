#!/usr/bin/env bash
# Write a Firefox copy of the extension to dist/firefox/ (gitignored), built from a
# COMMIT, never the working tree: `git archive <ref> extension`, ref default HEAD.
# Usage: scripts/build-firefox.sh [ref]   ($HM_DIST_DIR replaces dist/ as the output folder)
# Firefox runs Manifest V3 with background.scripts (no service worker) and wants a
# gecko id; everything else is the same code. The Chrome package (extension/) is
# untouched. Load dist/firefox/manifest.json in Firefox at about:debugging >
# This Firefox > Load Temporary Add-on.
set -euo pipefail
repo=$(cd "$(dirname "$0")/.." && pwd)
ref=${1:-HEAD}
git -C "$repo" rev-parse --verify --quiet "$ref^{commit}" >/dev/null || { echo "no such commit: $ref" >&2; exit 1; }
out="${HM_DIST_DIR:-$repo/dist}/firefox"
rm -rf "$out"
mkdir -p "$out"
git -C "$repo" archive "$ref" extension | tar -x -C "$out" --strip-components=1
# A packed copy asks for no development-only permission (scripts/store-manifest.mjs).
node "$repo/scripts/store-manifest.mjs" "$out/manifest.json"
node - "$out/manifest.json" "$out/manifest.json" <<'JS'
const fs = require('fs');
const [src, dst] = process.argv.slice(2);
const m = JSON.parse(fs.readFileSync(src, 'utf8'));
// The service worker's importScripts list, as plain background scripts.
m.background = { scripts: ['src/core/text.js', 'src/core/store.js', 'src/core/lists.js', 'src/core/settings.js', 'src/core/secret.js', 'src/core/log.js', 'src/background.js'] };
// Firefox 140 (Android 142) is the first to support data_collection_permissions, which AMO
// requires for new extensions (since 2025-11-03). Human Music collects and transmits no
// data: required ["none"].
m.browser_specific_settings = {
  gecko: { id: 'human-music@wai-lau', strict_min_version: '140.0', data_collection_permissions: { required: ['none'] } },
  gecko_android: { strict_min_version: '142.0' },
};
fs.writeFileSync(dst, JSON.stringify(m, null, 2) + '\n');
console.log(`wrote ${dst}`);
JS
echo "Firefox build of $(git -C "$repo" rev-parse --short "$ref") in dist/firefox ($(find "$out" -type f | wc -l) files)"
