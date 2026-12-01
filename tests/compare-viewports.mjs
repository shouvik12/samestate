// Verify tab-scoped viewport choices through the hosted demo and the unpacked extension.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {extname, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {Samestate} from '../mcp/chrome.mjs';

const root = resolve(fileURLToPath(new URL('../docs/', import.meta.url)));
const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml'};
const server = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  const file = resolve(root, '.' + (path.endsWith('/') ? path + 'index.html' : path));
  if (!file.startsWith(root + sep)) { response.writeHead(403).end(); return; }
  try {
    const content = readFileSync(file);
    response.writeHead(200, {'content-type': types[extname(file)] || 'application/octet-stream'}).end(content);
  } catch { response.writeHead(404).end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const origin = 'http://127.0.0.1:' + server.address().port;
const chrome = new Samestate();
let passed = 0;
const record = name => { passed++; console.log('ok  ' + name); };

async function evaluate(expression, session = chrome.session) {
  const {result, exceptionDetails} = await chrome.send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true, userGesture: true
  }, session);
  if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

async function until(expression, session = chrome.session) {
  const end = Date.now() + 20000;
  while (Date.now() < end) {
    if (await evaluate(expression, session).catch(() => false)) return;
    await delay(100);
  }
  throw Error('Timed out waiting for ' + expression);
}

const choices = session => evaluate('sitePanels.map(site => site.picker.value)', session);
async function ready(session = chrome.session) {
  await until("document.readyState === 'complete' && typeof sitePanels !== 'undefined' && active().length && active().every(d => d.ready)", session);
  await evaluate("$('#tour-intro-explore').click()", session);
}
async function compare(session = chrome.session) {
  await evaluate("$('#sites-toggle').click()", session);
  await until("sitesMode && sitePanels.length > 0 && sitePanels.every(site => site.url && !site.opening)", session);
}
async function reload(session = chrome.session) {
  await chrome.send('Page.reload', {}, session);
  await ready(session);
  await compare(session);
}
const pick = (index, value, session) => evaluate(`(() => {
  const picker = sitePanels[${index}].picker;
  picker.value = ${JSON.stringify(value)};
  picker.dispatchEvent(new Event('change', {bubbles: true}));
})()`, session);

async function reloadWithStoredValue(value, session) {
  await chrome.send('Page.enable', {}, session);
  const {identifier} = await chrome.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `sessionStorage.setItem('samestate.compareViewports', ${JSON.stringify(value)})`
  }, session);
  try { await reload(session); }
  finally { await chrome.send('Page.removeScriptToEvaluateOnNewDocument', {identifier}, session); }
}

try {
  await chrome.start();
  await chrome.send('Emulation.setDeviceMetricsOverride', {width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false}, chrome.session);
  await chrome.send('Page.navigate', {url: origin}, chrome.session);
  await ready();
  assert.ok(await evaluate("$('#reset-viewports').hidden"));
  await compare();
  assert.deepEqual(await choices(), ['wall', 'wall']);
  assert.ok(await evaluate(`(() => {
    const box = $('#reset-viewports').getBoundingClientRect();
    return box.width > 0 && box.left >= 0 && box.right <= innerWidth;
  })()`), 'Reset viewports must be visible in the toolbar');
  record('A new hosted tab starts both columns on All devices');

  await pick(1, 'responsive');
  await evaluate("window.retainedFrames = sitePanels.map(site => site.frame); $('#sites-toggle').click()");
  assert.ok(await evaluate("!sitesMode && $('#reset-viewports').hidden"));
  await compare();
  assert.deepEqual(await choices(), ['wall', 'responsive']);
  assert.ok(await evaluate('sitePanels.every((site, i) => site.frame === retainedFrames[i])'));
  record('Switching views keeps independent choices and the same preview frames');

  await evaluate("$('#sites-toggle').click()");
  await reload();
  assert.deepEqual(await choices(), ['wall', 'responsive']);
  record('Reloading from the device wall restores the comparison choices');

  await pick(0, 'desktop');
  await evaluate("$('#add-site').click()");
  await until('sitePanels.length === 3 && sitePanels.every(site => site.url && !site.opening)');
  assert.deepEqual(await choices(), ['desktop', 'responsive', 'wall']);
  await pick(2, 'iphone');
  await reload();
  assert.deepEqual(await choices(), ['desktop', 'responsive', 'iphone']);
  record('Reload restores fixed presets and extra comparison columns');

  await evaluate(`sitePanels[1].input.value = new URL('pricing.html', DEMO_URL).href;
    sitePanels[1].el.querySelector('form').requestSubmit();`);
  await until("sitePanels[1].url.pathname.endsWith('/pricing.html') && !sitePanels[1].opening");
  await evaluate(`window.openUrls = sitePanels.map(site => site.url.href);
    window.openFrames = sitePanels.flatMap(site => [site.frame, ...site.devices.map(d => d.iframe)]).filter(Boolean);
    $('#reset-viewports').click();`);
  assert.deepEqual(await choices(), ['wall', 'wall', 'wall']);
  assert.ok(await evaluate('sitePanels.every((site, i) => site.url.href === openUrls[i]) && openFrames.every(frame => frame.isConnected)'));
  await reload();
  assert.deepEqual(await choices(), ['wall', 'wall', 'wall']);
  record('Reset applies to every column, preserves loaded previews, and survives reload');

  await pick(1, 'responsive');
  await evaluate("sitePanels[2].el.querySelector('.site-close').click()");
  await reload();
  assert.deepEqual(await choices(), ['wall', 'responsive']);
  record('Closing a column removes its saved viewport');

  const {targetId} = await chrome.send('Target.createTarget', {url: origin});
  const {sessionId: independent} = await chrome.send('Target.attachToTarget', {targetId, flatten: true});
  await ready(independent);
  await compare(independent);
  assert.deepEqual(await choices(independent), ['wall', 'wall']);
  assert.deepEqual(await choices(), ['wall', 'responsive']);
  record('An independent new tab starts with defaults and keeps the first tab separate');

  await pick(0, 'desktop');
  await pick(0, 'iphone', independent);
  await pick(1, 'desktop', independent);
  assert.deepEqual(await choices(), ['desktop', 'responsive']);
  assert.deepEqual(await choices(independent), ['iphone', 'desktop']);
  await evaluate("$('#reset-viewports').click()", independent);
  await reload();
  await reload(independent);
  assert.deepEqual(await choices(), ['desktop', 'responsive'],
    'Reset in the other tab must preserve this comparison after reload');
  assert.deepEqual(await choices(independent), ['wall', 'wall'],
    'The reset comparison must keep All devices after reload');
  record('Reset in one tab survives reloading both tabs without clearing the other viewport pair');
  await pick(0, 'wall');

  const existing = new Set((await chrome.send('Target.getTargets')).targetInfos.map(target => target.targetId));
  await evaluate(`(() => {
    const opener = sitePanels[0].devices.find(d => d.iframe).iframe.contentWindow;
    const child = opener.open('about:blank');
    window.copiedViewports = child.sessionStorage.getItem(siteViewportKey);
    child.location.href = location.href;
  })()`);
  assert.deepEqual(JSON.parse(await evaluate('copiedViewports')), ['wall', 'responsive']);
  let opened;
  for (let i = 0; i < 100 && !opened; i++) {
    opened = (await chrome.send('Target.getTargets')).targetInfos.find(target => !existing.has(target.targetId) && target.type === 'page' && target.url.startsWith(origin));
    if (!opened) await delay(100);
  }
  assert.ok(opened, 'The tab opened from the existing comparison was not found');
  const {sessionId: child} = await chrome.send('Target.attachToTarget', {targetId: opened.targetId, flatten: true});
  await ready(child);
  await compare(child);
  assert.deepEqual(await choices(child), ['wall', 'wall']);
  record('A tab opened from another tab starts fresh even when sessionStorage was copied');

  await reloadWithStoredValue('broken JSON', child);
  assert.deepEqual(await choices(child), ['wall', 'wall']);
  await reloadWithStoredValue(JSON.stringify(['responsive', 'removed-device']), child);
  assert.deepEqual(await choices(child), ['responsive', 'wall']);
  record('Malformed storage and retired device presets fall back safely');

  await chrome.send('Page.addScriptToEvaluateOnNewDocument', {
    source: "Object.defineProperty(window, 'sessionStorage', {get() { throw new DOMException('Storage blocked', 'SecurityError'); }});"
  }, child);
  await reload(child);
  await pick(1, 'responsive', child);
  await evaluate("$('#reset-viewports').click()", child);
  assert.deepEqual(await choices(child), ['wall', 'wall']);
  record('Comparison controls work when session storage is blocked');

  await chrome.send('Page.navigate', {url: chrome.base}, chrome.session);
  await ready();
  await compare();
  await pick(1, 'responsive');
  await reload();
  assert.deepEqual(await choices(), ['wall', 'responsive']);
  await evaluate("$('#reset-viewports').click()");
  assert.deepEqual(await choices(), ['wall', 'wall']);
  record('The unpacked extension also restores and resets viewport choices');

  await pick(1, 'responsive');
  const beforeDuplicate = new Set((await chrome.send('Target.getTargets')).targetInfos.map(target => target.targetId));
  await evaluate('chrome.tabs.getCurrent().then(tab => chrome.tabs.duplicate(tab.id)).then(() => true)');
  let duplicate;
  for (let i = 0; i < 100 && !duplicate; i++) {
    duplicate = (await chrome.send('Target.getTargets')).targetInfos.find(target =>
      !beforeDuplicate.has(target.targetId) && target.type === 'page' && target.url === chrome.base);
    if (!duplicate) await delay(100);
  }
  assert.ok(duplicate, 'The duplicated extension tab was not found');
  const {sessionId: duplicated} = await chrome.send('Target.attachToTarget', {targetId: duplicate.targetId, flatten: true});
  await ready(duplicated);
  await compare(duplicated);
  assert.deepEqual(await choices(duplicated), ['wall', 'wall']);
  record('Duplicating an extension tab also starts its comparison on All devices');
} finally {
  await chrome.close();
  server.closeAllConnections();
  await new Promise(done => server.close(done));
}
console.log(`\n${passed} comparison viewport checks passed`);
