// The extension manifest is the release source; --write synchronizes the plugin and app labels.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const plugin = read('../.claude-plugin/plugin.json');
const extension = read('../extension/manifest.json');
assert.match(extension.version, /^\d+(?:\.\d+){1,3}$/, 'Use a Chrome-compatible numeric release version.');
const synchronize = process.argv.includes('--write');
if (synchronize) {
  const file = new URL('../.claude-plugin/plugin.json', import.meta.url);
  writeFileSync(file, readFileSync(file, 'utf8').replace(/("version"\s*:\s*")[^"]*(")/,
    (_, before, after) => before + extension.version + after));
  plugin.version = extension.version;
}
assert.equal(plugin.version, extension.version,
  'Release the plugin and extension together. Run node tools/check-versions.mjs --write.');
const badge = `<span id="app-version" class="app-version" aria-label="Version ${extension.version}">v${extension.version}</span>`;
for (const path of ['extension/app.html', 'docs/index.html']) {
  const file = new URL('../' + path, import.meta.url);
  let html = readFileSync(file, 'utf8');
  const labels = html.match(/<span\b[^>]*\bid="app-version"[^>]*>[^<]*<\/span>/g) || [];
  assert.equal(labels.length, 1, path + ' must display exactly one app version.');
  if (synchronize) {
    html = html.replace(labels[0], badge);
    writeFileSync(file, html);
  }
  assert.ok(html.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0].includes(badge),
    path + ' must show v' + extension.version + ' in the header. Run node tools/check-versions.mjs --write.');
}
const base = process.env.SAMESTATE_VERSION_BASE;
if (base && !/^0+$/.test(base)) {
  const git = args => execFileSync('git', args, {cwd: root, encoding: 'utf8'});
  const changed = git(['diff', '--name-only', base, '--', 'extension', 'mcp', 'skills', '.claude-plugin'])
    .trim().split('\n').filter(path => path && !(path.startsWith('mcp/') && path.endsWith('.md')));
  if (changed.length) {
    const previous = JSON.parse(git(['show', base + ':.claude-plugin/plugin.json']));
    const before = previous.version.split('.').map(Number);
    const after = plugin.version.split('.').map(Number);
    const part = [0, 1, 2, 3].find(index => (after[index] || 0) !== (before[index] || 0));
    assert.ok(part !== undefined && (after[part] || 0) > (before[part] || 0),
      'Bundled plugin files changed. Increment both release versions so installed plugins receive the update.');
  }
}
console.log('App, hosted demo, plugin and extension versions match at ' + extension.version);
