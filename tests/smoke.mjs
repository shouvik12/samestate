// End-to-end smoke test: plays the guided demo of the web build (docs/) in headless Chrome and checks
// what each step did to the sample site. No npm packages: Node 22's WebSocket talks to Chrome directly.
//
//   node tests/smoke.mjs                  uses Chrome from CHROME_PATH or the usual install location
//   SMOKE_HEADED=1 node tests/smoke.mjs   shows the browser window while it runs
//   SMOKE_ROOT=path node tests/smoke.mjs  serves another copy of the web build instead of docs/
//   SMOKE_PACE=0.05 node tests/smoke.mjs accelerates reading delays; real page/tool waits stay intact
//   SMOKE_SHOTS=path node tests/smoke.mjs saves Search, Measure and human-review proof screenshots
//   SMOKE_RECENT=1 node tests/smoke.mjs focuses on the recent-features chapter
import { spawn, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(process.env.SMOKE_ROOT || fileURLToPath(new URL('../docs/', import.meta.url)));
const PACE = Number(process.env.SMOKE_PACE) || 0.3; // ?tour-pace: shorter reading pauses, same waits for the previews
const TIMEOUT = 10 * 60_000;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webm': 'video/webm', '.mp4': 'video/mp4', '.gif': 'image/gif', '.json': 'application/json' };

function serve() {
  const server = createServer((req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = resolve(ROOT, '.' + path);
    if (file !== ROOT && !file.startsWith(ROOT + sep)) { res.writeHead(403).end(); return; }
    try {
      if (!statSync(file).isFile()) throw new Error();
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(readFileSync(file));
    } catch { res.writeHead(404).end(); }
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => done(server)));
}

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  if (process.platform === 'darwin') return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  if (process.platform === 'win32') return 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try { return execFileSync('which', [name], { encoding: 'utf8' }).trim(); } catch {}
  }
  throw new Error('Chrome not found. Set CHROME_PATH.');
}

function launch(profile) {
  const args = [
    process.env.SMOKE_HEADED ? '' : '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--window-size=1600,1000', '--autoplay-policy=no-user-gesture-required',
    process.env.CI ? '--no-sandbox' : '', 'about:blank'
  ].filter(Boolean);
  const chrome = spawn(findChrome(), args, { stdio: ['ignore', 'ignore', 'pipe'] });
  return new Promise((done, fail) => {
    let log = '';
    const timer = setTimeout(() => fail(new Error('Chrome did not start:\n' + log)), 30_000);
    chrome.stderr.on('data', chunk => {
      log += chunk;
      const match = log.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timer); done({ chrome, port: new URL(match[1]).port }); }
    });
    chrome.on('exit', code => { clearTimeout(timer); fail(new Error(`Chrome exited (${code}):\n${log}`)); });
  });
}

class Session {
  constructor(url) { this.ws = new WebSocket(url); this.next = 0; this.pending = new Map(); this.handlers = {}; }
  open() {
    this.ws.onmessage = event => {
      const message = JSON.parse(event.data);
      if (!message.id) { (this.handlers[message.method] || []).forEach(handle => handle(message.params)); return; }
      const call = this.pending.get(message.id);
      this.pending.delete(message.id);
      if (message.error) call.fail(new Error(message.error.message)); else call.done(message.result);
    };
    return new Promise((done, fail) => { this.ws.onopen = done; this.ws.onerror = () => fail(new Error('Could not connect to Chrome')); });
  }
  send(method, params = {}) {
    const id = ++this.next;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((done, fail) => this.pending.set(id, { done, fail }));
  }
  on(method, handle) { (this.handlers[method] ||= []).push(handle); }
  async evaluate(expression) {
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  }
}

// Runs in the app page before its scripts. After each tour step it checks the state that step should leave.
// It reads the app's own top-level variables (DEVICES, findings, pageScreens…), which resolve when a check runs.
const PROBE = `(() => {
  if (window.top !== window) return;
  localStorage.setItem('samestate.tourMuted','true'); // Scene checks run silently; tour-voice.mjs covers real audio playback.
  const results = [], memory = {};
  memory.savedTest = JSON.stringify({samestate:'test',version:1,site:'demo:index.html',plan:'Keep my saved test',steps:[{do:'expect',text:'Customer stories'}]});
  memory.groups = JSON.stringify(['meta','capture']);
  memory.baseline = JSON.stringify({at:123456,items:[]});
  localStorage.setItem('samestate.test',memory.savedTest);
  localStorage.setItem('samestate.checkGroups',memory.groups);
  localStorage.setItem('samestate.baseline.'+location.origin,memory.baseline);
  window.__smoke = { results, done: false };
  const phone = () => DEVICES.find(d => d.id === 'iphone');
  const byId = id => DEVICES.find(d => d.id === id);
  const docOf = d => { try { return d.iframe.contentDocument; } catch { return null; } };
  const docs = () => workspaceScreens().map(docOf).filter(Boolean);
  const count = test => docs().filter(test).length;
  const top = (d, selector) => Math.round(docOf(d).querySelector(selector).getBoundingClientRect().top);
  const scrollOf = d => Math.round(d.iframe.contentWindow.scrollY);
  const visibleText = selector => [...document.querySelectorAll(selector)].filter(el => !el.closest('[hidden]')).map(el => el.textContent);
  const checks = {
    'Click sync': () => [count(d => d.querySelector('#drawer.open') || d.querySelector('.dd-menu:not([hidden])')) === 7, 'screens with Products open: ' + count(d => d.querySelector('#drawer.open') || d.querySelector('.dd-menu:not([hidden])'))],
    'Same state, different layout': () => [count(d => d.querySelector('#signin')?.open) === 7, 'sign-in dialogs open: ' + count(d => d.querySelector('#signin')?.open)],
    'Any screen can lead': () => [count(d => d.querySelector('#signin')?.open) === 0, 'sign-in dialogs open: ' + count(d => d.querySelector('#signin')?.open)],
    'Twin controls': () => {
      const dark = count(d => d.documentElement.classList.contains('dark'));
      const entry = [...document.querySelectorAll('#log .entry')].find(e => e.querySelector('.h').textContent.startsWith('iPhone 11 Pro · click'));
      const desktop = [...(entry?.querySelectorAll('.r') || [])].find(r => r.querySelector('b').textContent === 'Desktop')?.querySelector('.tag').textContent;
      return [dark === 7 && desktop === 'matched', 'dark screens: ' + dark + ', Desktop: ' + desktop];
    },
    'Works both ways': () => [count(d => d.documentElement.classList.contains('dark')) === 0, 'dark screens: ' + count(d => d.documentElement.classList.contains('dark'))],
    'Device identity': () => {
      const banners = workspaceScreens().filter(d => !docOf(d).querySelector('#app-banner').hidden).map(d => d.id).sort().join(',');
      const phoneWindow = phone().iframe.contentWindow, deskWindow = byId('desktop').iframe.contentWindow;
      const phoneOk = /iPhone/.test(phoneWindow.navigator.userAgent) && phoneWindow.navigator.maxTouchPoints === 5 && phoneWindow.devicePixelRatio === 3
        && phoneWindow.matchMedia('(hover: none) and (pointer: coarse)').matches && phoneWindow.matchMedia('(min-resolution: 2dppx)').matches;
      // Desktop keeps the browser's own identity. Its hover and pointer come from the computer, so they are compared
      // with this page's rather than expected to be a mouse: CI runners have no pointing device, so hover: none there.
      const media = w => ['(hover: none)', '(pointer: coarse)'].map(q => w.matchMedia(q).matches).join();
      const deskOk = media(deskWindow) === media(window) && deskWindow.navigator.userAgent === navigator.userAgent && deskWindow.navigator.maxTouchPoints === navigator.maxTouchPoints;
      return [banners === 'android,iphone,pixel' && phoneOk && deskOk, 'app banner on: ' + banners + ', iPhone identity: ' + phoneOk + ', Desktop unchanged: ' + deskOk + ' (hover none, coarse: ' + media(deskWindow) + ')'];
    },
    'Scroll sync': () => {
      const scrolled = workspaceScreens().filter(d => scrollOf(d) > 200).length, plans = top(byId('desktop'), '#plans');
      return [scrolled === 7 && plans < 250, 'scrolled screens: ' + scrolled + ', Desktop #plans at ' + plans + 'px'];
    },
    'Difference report': () => {
      const table = reportGroups.find(g => g.kind === 'Table is wider than its container');
      return [findings.length > 20 && table?.screens.length >= 3, findings.length + ' findings in ' + reportGroups.length + ' issues, wide table on ' + (table?.screens.length || 0) + ' screens'];
    },
    'Annotations': () => { const notes = phone().el.querySelectorAll('.preview-note').length; return [notes === 1, 'notes on the iPhone: ' + notes]; },
    'Video playback': () => {
      memory.phoneScroll = scrollOf(phone());
      memory.deskScroll = scrollOf(byId('desktop'));
      const playing = count(d => { const v = d.querySelector('video'); return v && !v.paused; });
      return [playing === 7, 'videos playing: ' + playing];
    },
    'Unlink a screen': () => {
      // Customer stories is near the end of the page, so a tall screen stops short of putting it at the top.
      const stayed = Math.abs(scrollOf(phone()) - memory.phoneScroll) < 5, desk = scrollOf(byId('desktop'));
      memory.phoneScroll = scrollOf(phone());
      return [!phone().linked && stayed && desk > memory.deskScroll + 100, 'iPhone linked: ' + phone().linked + ', stayed: ' + stayed + ', Desktop scrolled ' + memory.deskScroll + ' → ' + desk];
    },
    'Align screens': () => [phone().linked && scrollOf(phone()) > memory.phoneScroll + 100, 'iPhone linked: ' + phone().linked + ', scrolled ' + memory.phoneScroll + ' → ' + scrollOf(phone())],
    'Follow links': () => {
      const pricing = count(d => d.location.pathname.endsWith('/pricing.html'));
      const entry = [...document.querySelectorAll('#log .entry')].find(e => e.querySelector('.h').textContent.startsWith('Desktop · open'));
      const opened = [...(entry?.querySelectorAll('.tag') || [])].filter(tag => tag.textContent === 'opened').length;
      return [pricing === 7 && opened === 6, 'screens on pricing.html: ' + pricing + ', Sync log "opened": ' + opened];
    },
    'Back from any screen': () => { const home = count(d => d.location.pathname.endsWith('/index.html')); return [home === 7, 'screens back on index.html: ' + home]; },
    'Free placement': () => {
      const between = phone().x > byId('desktop').x && phone().x < byId('macbook').x;
      return [document.querySelector('#frames').classList.contains('free') && between, 'x: Desktop ' + byId('desktop').x + ', iPhone ' + phone().x + ', MacBook ' + byId('macbook').x];
    },
    'Preview scale': () => { const scale = phone().el.querySelector('[data-a=scale]').textContent; return [scale === '100%', 'iPhone scale: ' + scale]; },
    'Back to the grid': () => {
      const free = document.querySelector('#frames').classList.contains('free'), scale = phone().el.querySelector('[data-a=scale]').textContent;
      return [!free && scale !== '100%', 'free placement: ' + free + ', iPhone scale: ' + scale];
    },
    'Device catalog': () => {
      const folds = visibleText('#devlist .device-options > *').filter(text => /fold/i.test(text)).length;
      return [document.querySelector('#device-search').value === 'fold' && folds >= 3, 'foldables listed: ' + folds];
    },

    'Preview fixes and baselines': () => [appliedFixes.size > 0 && !findings.some(f => f.kind === 'Table is wider than its container') && compareBaseline().fixed.some(f => f.kind === 'Table is wider than its container'), 'table fixed against a saved baseline'],
    'Accessibility, vitals and page weight': () => [catFilter === 'Network' && ['Accessibility','Performance','Network'].every(cat => findings.some(f => f.cat === cat)), 'categories ' + [...new Set(findings.map(f=>f.cat))].join(', ')],
    'Sweep responsive widths': () => [!sweepRun && phone().sweepW == null && findings.some(f=>f.cat === 'Widths' && /320–/.test(f.title)), document.querySelector('#sweep-status').textContent],
    'Screen settings and long text': () => [longText && !screenSettings && count(d=>d.querySelector('h1').textContent.length > 35) === 7, 'longer text on every preview'],
    'Breakpoint screens': () => [active().length >= 3 && active().every(d=>d.breakpoint && d.ready) && document.querySelector('#breakpoint-edges').checked, active().length + ' ready breakpoint screens'],
    'Debug overlays': () => [debugTools(phone()).has('contrast') && debugTools(phone()).has('target') && active().filter(d=>d !== phone()).every(d=>!debugTools(d).size), 'contrast and target overlays on the iPhone only'],
    'Visual simulators': () => [active().every(d=>debugSim(d) === 'protanopia' && !!d.iframe.style.filter), 'protanopia on every screen'],
    'Rulers and layout grids': () => [document.querySelector('#grid-dialog').open && ['rulers','columns','baseline'].every(k=>debugTools(phone()).has(k)) && document.querySelector('#tour').parentNode.id === 'grid-dialog', 'grids active, tour controls inside native dialog'],
    'Design reference overlay': () => [document.querySelector('#design-dialog').open && byId('desktop').design?.mode === 'difference' && !!docOf(byId('desktop')).querySelector('samestate-design') && document.querySelector('#tour-callout').parentNode.id === 'design-dialog', 'actual reference overlay with difference blend'],
    'Find elements across screens': () => [/^Match 1 highlighted/.test(document.querySelector('#find-status').textContent), document.querySelector('#find-status').textContent],
    'Forms, typing sync and live reload': () => [SYNC.form[1] && count(d=>d.querySelector('#signin').open && d.querySelector('#signin input[type=email]').value.includes('@')) === 7, 'forms filled on all seven previews; typing sync on'],
    'Search every tool': () => [document.querySelector('#command-bar').open && commandList[0]?.id === 'panel:meta' && document.querySelector('#tour').parentNode.id === 'command-bar', commandList.length + ' metadata matches; tour remains active'],
    'Meta and social previews': () => [!document.querySelector('#pane-meta').hidden && !!lastMeta && document.querySelectorAll('#meta-view .cards section').length === 7, 'metadata and seven social cards'],
    'Console across devices': () => [consoleEntries.get('info|Samestate demo: this message came from the preview.')?.screens.size === 7 && !document.querySelector('#pane-console').hidden, 'one real preview message grouped across seven screens'],
    'Outline and measurements': () => { const v=samestateOutline.get(); return [!!v.data?.headings.length && v.measurement?.tag === 'h1' && v.measurement.rect.width > 0 && active().some(d=>d.outlineState?.headings), v.measurement?.rect.width + ' CSS px heading']; },
    'Keyboard order and landmarks': () => [document.querySelector('#outline-mode').value === 'focus' && samestateOutline.get().data.focus.length > 0 && active().some(d=>d.outlineState?.focus), samestateOutline.get().data.focus.length + ' estimated focus stops'],
    'Replay a saved test': () => [samestateTest.get().steps.length === 4 && !samestateTest.busy && document.querySelectorAll('#test-steps .ok').length === 4 && localStorage.getItem('samestate.test') === memory.savedTest, document.querySelector('#test-status').textContent],
    'Optional AI test writing': () => [document.querySelector('#test-ai').open && !samestateTest.busy, 'AI setup shown; no AI run'],
    'Run all checks': () => { const r=samestateChecks.get(); return [!!r.finishedAt && !samestateChecks.running && r.results.filter(x=>!x.manual).length === 4 && r.results.filter(x=>x.manual).every(x=>x.status === 'review'), r.results.length + ' combined results; manual decisions pending']; },
    'Human review and combined results': () => [samestateChecks.get().results.filter(x=>x.manual && x.status === 'review').length >= 10 && !document.querySelector('#checks-export-json').disabled, 'human reviews pending and exports available'],
    'Share workspaces and reports': () => [document.querySelector('#workspaces-drawer').open && !!document.querySelector('#workspace-export') && !!document.querySelector('#workspace-import'), 'workspace save/export/import drawer shown'],
    'Themes': () => { const themed = themePreviews().filter(d => d.themeCss).length; return [themed === 7, 'themed previews: ' + themed + ' (' + document.querySelector('#theme-status').textContent + ')']; },
    'Page steps': () => {
      const menu = pageScreens[1] && docOf(pageScreens[1])?.querySelector('#drawer.open');
      return [pageScreens.length === 2 && !!menu, 'steps: ' + pageScreens.length + ', Step 2 menu open: ' + !!menu];
    },
    'Follow a link': () => {
      const last = pageScreens[2], page = last && docOf(last)?.location.pathname;
      return [pageScreens.length === 3 && /pricing\\.html$/.test(page || ''), 'steps: ' + pageScreens.length + ', Step 3: ' + page];
    },
    'Compare sites': () => {
      const pages = sitePanels.map(site => site.url?.pathname.split('/').pop()), screens = sitePanels.map(site => siteScreens(site).length);
      return [sitesMode && pages.join() === 'index.html,pricing.html' && screens.join() === '7,7', 'columns: ' + pages.join(' + ') + ', screens: ' + screens.join(' + ')];
    },
    'Comparison viewports': () => [sitesMode && sitePanels.map(site => site.picker.value).join() === 'desktop,responsive' && sitePanels.map(site => site.url?.pathname.split('/').pop()).join() === 'index.html,pricing.html', 'Desktop and Responsive retained after returning from the device wall'],
    'Reset comparison viewports': () => [sitesMode && sitePanels.every(site => site.picker.value === 'wall') && sitePanels.map(site => site.url?.pathname.split('/').pop()).join() === 'index.html,pricing.html' && sitePanels.every(site => siteScreens(site).length === 7), 'both columns reset to All devices with their addresses kept'],
    'Screenshot and Record': () => {
      const ids = ['#screenshot', '#record', '#auto-shots', '#shot-rate', '#shot-unit', '#record-rate'];
      return [ids.every(id => document.querySelector(id)), 'capture controls present: ' + ids.filter(id => document.querySelector(id)).length + ' of ' + ids.length];
    },
    'Day and night': () => {
      const shown = document.documentElement.dataset, saved = [localStorage.getItem('samestate.uiTheme') || 'samestate', localStorage.getItem('samestate.uiMode') || 'dark'];
      return [shown.uiTheme === 'clean' && shown.uiMode !== saved[1] && saved[0] === 'samestate', 'showing ' + shown.uiTheme + ' ' + shown.uiMode + ', saved ' + saved.join(' ')];
    },
    'That is the tour': () => {
      const back = !sitesMode && !pageSteps, theme = document.documentElement.dataset.uiTheme + ' ' + document.documentElement.dataset.uiMode;
      return [back && theme === 'samestate dark' && localStorage.getItem('samestate.test') === memory.savedTest && samestateTest.get().plan === 'Keep my saved test' && localStorage.getItem('samestate.checkGroups') === memory.groups && localStorage.getItem('samestate.baseline.'+location.origin) === memory.baseline && !samestateTest.busy && !samestateChecks.running && samestateChecks.get() === null && !document.querySelector('#checks-results').childElementCount, 'back on the device wall: ' + back + ', theme ' + theme];
    }
  };
  addEventListener('DOMContentLoaded', () => {
    if (!window.__smokeRecent) return;
    const keep = new Set([...samestateTourFeatures.titles, 'Themes', 'Day and night', 'That is the tour']);
    const recent = STEPS.filter(step=>keep.has(step.title));
    STEPS.splice(0,STEPS.length,...recent);
  },{once:true});
  document.addEventListener('samestate-tour-step', event => {
    const { step, title } = event.detail;
    let ok = false, detail = 'no check for this step';
    try { [ok, detail] = checks[title] ? checks[title]() : [false, detail]; } catch (error) { detail = 'check failed: ' + error.message; }
    results.push({ step, title, ok, detail, at: Math.round(performance.now() / 1000) });
    if (window.__smokeCaptures?.includes(title)) { __smoke.capture = title; setTourPaused(true); }
    if (step === STEPS.length) window.__smoke.done = true;
  });
})();`;

// Runs after the tour, on the sample site it leaves open: report export and saved workspaces.
const AFTER_TOUR = `(async () => {
  const results = [], wait = ms => new Promise(done => setTimeout(done, ms));
  const files = [];
  HTMLAnchorElement.prototype.click = function () { if (this.download) files.push(fetch(this.href).then(r => r.text())); };
  const record = (title, ok, detail) => results.push({ title, ok: !!ok, detail });
  try {
    await detect(true);
    for (const format of ['md', 'csv', 'html']) document.querySelector('[data-export=' + format + ']').click();
    const [md, csv, html] = await Promise.all(files);
    record('Export Markdown', md.startsWith('# Samestate difference report') && md.includes('Table is wider than its container'), md.split('\\n').length + ' lines');
    const rows = csv.trim().split('\\r\\n').length - 1;
    record('Export CSV', csv.includes('Severity,Category,Issue,Screen') && rows === findings.length, rows + ' rows for ' + findings.length + ' findings');
    record('Export HTML', html.includes('<h1>Samestate difference report</h1>') && html.includes('class="problem issue"'), html.length + ' characters');
  } catch (error) { record('Export', false, error.message); }
  try {
    const android = DEVICES.find(d => d.id === 'android');
    selectDevice(android, false); setZoom(80);
    document.querySelector('#workspace-name').value = 'Smoke test';
    document.querySelector('#workspace-form').requestSubmit();
    selectDevice(android, true); setZoom(100);
    const row = [...document.querySelectorAll('#workspace-list .workspace')].find(li => li.textContent.includes('Smoke test'));
    row.querySelector('.pill').click();
    for (let i = 0; i < 100 && !document.querySelector('#workspace-status').textContent.startsWith('Opened'); i++) await wait(100);
    const zoomText = document.querySelector('#zoomv').textContent;
    record('Workspace save and open', !android.on && zoomText === '80%' && active().length === 6, 'Android selected: ' + android.on + ', zoom ' + zoomText + ', screens ' + active().length);
  } catch (error) { record('Workspace save and open', false, error.message); }
  // The report tools added on top of the difference report, on the same sample site.
  try {
    await detect(true);
    const cats = new Set(findings.map(f => f.cat));
    record('Accessibility and network checks', cats.has('Accessibility') && cats.has('Network'), [...cats].join(', '));
    localStorage.removeItem(baselineKey()); saveBaseline();
    const table = () => issueGroups(findings).find(g => g.kind === 'Table is wider than its container');
    toggleFix(table().items); await wait(300); await detect(true);
    const state = compareBaseline();
    record('Fix preview and baseline', !table() && state.fixed.some(item => item.kind === 'Table is wider than its container'), state.fixed.length + ' fixed since the baseline, ' + state.added + ' new');
    undoAllFixes(); await detect(true); localStorage.removeItem(baselineKey());
    record('Undo fix preview', !!table(), 'table issue back on ' + (table()?.screens.length || 0) + ' screens');
    document.querySelector('#long-text').click(); await wait(400);
    const long = active()[0].iframe.contentDocument.querySelector('h1').textContent;
    document.querySelector('#long-text').click(); await wait(400);
    const back = active()[0].iframe.contentDocument.querySelector('h1').textContent;
    record('Long text', long.length > back.length * 1.25 && !back.includes('lörem'), back.length + ' → ' + long.length + ' characters, then back');
    const settings = document.querySelector('#screen-settings');
    settings.value = 'text'; settings.dispatchEvent(new Event('change')); await wait(400);
    const sizes = active().slice(0, 2).map(d => d.iframe.contentWindow.getComputedStyle(d.iframe.contentDocument.documentElement).fontSize);
    settings.value = ''; settings.dispatchEvent(new Event('change')); await wait(300);
    const uiBg = () => getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    const darkBg = uiBg(); document.querySelector('#ui-mode').click(); const lightBg = uiBg();
    const themeSelect = document.querySelector('#ui-theme'); themeSelect.value = 'clay'; themeSelect.dispatchEvent(new Event('change')); const clayBg = uiBg();
    themeSelect.value = 'samestate'; themeSelect.dispatchEvent(new Event('change')); document.querySelector('#ui-mode').click();
    record('Interface themes', new Set([darkBg, lightBg, clayBg]).size === 3 && uiBg() === darkBg && Array.from(themeSelect.options).some(option => option.value === 'clean'), themeSelect.options.length + ' themes; background ' + darkBg + ' → ' + lightBg + ' (day) → ' + clayBg + ' (Clay day) → ' + uiBg());
    record('Sign-ins option hidden in the web demo', document.querySelector('#sign-ins-row').hidden, 'Use my sign-ins is extension-only');
    record('Screen settings', sizes[1] === parseFloat(sizes[0]) * 2 + 'px', 'root font size ' + sizes.join(' and '));

  } catch (error) { record('Report tools', false, error.message); }
  try { // Debug menu: one screen's tools, then a simulator for every screen
    const pause = ms => new Promise(done => setTimeout(done, ms));
    const iphone = active().find(d => d.id === 'iphone');
    iphone.el.querySelector('[data-a=debug]').click(); await pause(150);
    const opened = !debugMenu.hidden && debugMenu.querySelectorAll('[role=menuitemcheckbox]').length >= 19 && debugMenu.querySelectorAll('[role=menuitemradio]').length >= 20;
    debugMenu.querySelector('[data-tool="layout"]').click(); await pause(500);
    const outline = iphone.iframe.contentWindow.getComputedStyle(iphone.iframe.contentDocument.querySelector('h1')).outlineStyle;
    const others = active().filter(d => d !== iphone).every(d => d.iframe.contentWindow.getComputedStyle(d.iframe.contentDocument.querySelector('h1')).outlineStyle === 'none');
    debugMenu.querySelector('[data-tool="layout"]').click(); closeDebugMenu(false);
    record('Debug tools on one screen', opened && outline === 'solid' && others, 'menu open: ' + opened + ', iPhone outline: ' + outline + ', other screens untouched: ' + others);
    document.querySelector('#debug-all').click(); await pause(150);
    debugMenu.querySelector('[data-sim="night"]').click(); await pause(200);
    const night = active().filter(d => d.iframe.style.filter.includes('sepia')).length;
    debugMenu.querySelector('[data-sim=""]').click(); closeDebugMenu(false); await pause(100);
    const cleared = active().every(d => !d.iframe.style.filter);
    record('Simulator on every screen', night === active().length && cleared, 'night mode on ' + night + ' of ' + active().length + ' screens, then cleared: ' + cleared);
  } catch (error) { record('Debug menu', false, error.message); }
  try { // Command bar, Find elements and the Meta panel
    const pause = ms => new Promise(done => setTimeout(done, ms));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); await pause(100);
    const input = document.querySelector('#command-input'); input.value = 'night mode'; input.dispatchEvent(new Event('input'));
    const first = commandList[0]?.label;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await pause(300);
    const night = active().filter(d => d.iframe.style.filter.includes('sepia')).length;
    debugTarget = 'all'; setSim(''); debugTarget = null;
    record('Command bar', first === 'Simulator: Night mode' && night === active().length, 'first match: ' + first + ', night mode on ' + night + ' screens');
    document.querySelector('#find-selector').value = 'h1'; await findElements(1);
    const findText = document.querySelector('#find-status').textContent;
    record('Find elements', /^Match 1 highlighted/.test(findText), findText.slice(0, 80));
    showTab('meta'); await readMeta(); await pause(200);
    const cards = document.querySelectorAll('#meta-view .cards section').length;
    record('Meta panel', !!lastMeta && cards === 7, 'title ' + (lastMeta?.title.length ?? 0) + ' characters, ' + cards + ' social previews');
  } catch (error) { record('Command bar, find and meta', false, error.message); }
  return results;
})()`;

// Buttons that remove themselves when clicked (a cookie banner's Accept, a list item's Remove). Real mouse events:
// the tour's own clicks are synthetic and do not go through the click listener.
async function removedButtons(page) {
  const out = [], wait = ms => new Promise(done => setTimeout(done, ms));
  const record = (title, ok, detail) => out.push({ title, ok: !!ok, detail });
  const fresh = setup => page.evaluate(`(async () => {
    closeDebugMenu?.(false);
    for (const d of active()) { d.ready = false; d.iframe.contentWindow.location.reload(); }
    for (let i = 0; i < 80 && !active().every(d => d.ready); i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 600));
    for (const d of active()) { const doc = d.iframe.contentDocument; (${setup})(doc, d); }
    document.querySelector('#log').replaceChildren(); entries.clear();
    return active().length;
  })()`);
  const click = async selector => {
    const at = await page.evaluate(`(async () => {
      const d = active().find(x => x.id === 'iphone'), el = d.iframe.contentDocument.querySelector(${JSON.stringify(selector)});
      d.el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); el.scrollIntoView({ block: 'center', behavior: 'instant' });
      await new Promise(r => setTimeout(r, 400));
      const f = d.iframe.getBoundingClientRect(), r = el.getBoundingClientRect(), k = f.width / d.iframe.offsetWidth;
      return { x: f.left + (r.left + r.width / 2) * k, y: f.top + (r.top + r.height / 2) * k };
    })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
    await wait(2600);
  };
  const count = test => page.evaluate(`active().filter(d => (${test})(d.iframe.contentDocument)).length`);
  const tags = () => page.evaluate(`[...document.querySelectorAll('#log .entry .tag')].map(t => t.textContent).join(',')`);
  const LIST = `doc => { const ul = doc.createElement('ul'); ul.id = 'smoke-list'; ul.style.cssText = 'position:fixed;left:0;top:60px;z-index:99;background:#fff';
    for (const n of ['A','B','C']) { const li = doc.createElement('li'), b = doc.createElement('button'); li.dataset.item = n; b.textContent = 'Remove'; b.className = 'rm'; b.onclick = () => li.remove(); li.append(b); ul.append(li); }
    doc.body.append(ul); }`;
  const items = () => page.evaluate(`active().map(d => [...d.iframe.contentDocument.querySelectorAll('#smoke-list li')].map(l => l.dataset.item).join('')).join(' ')`);
  try {
    const screens = await fresh('() => {}');
    const before = await count(`d => !!d.querySelector('#cookies')`);
    await click('#cookies button');
    const after = await count(`d => !!d.querySelector('#cookies')`), log = await tags();
    record('Cookie banner on every screen', before === screens && after === 0 && log === Array(screens - 1).fill('same').join(','), `banners ${before} → ${after}, Sync log: ${log || 'nothing'}`);

    await fresh(LIST); await click('#smoke-list li:first-child button');
    const removed = await items();
    record('Remove item on every screen', removed === Array(screens).fill('BC').join(' '), removed);
    await click('#smoke-list li:first-child button');
    const twice = await items();
    record('Remove the next item', twice === Array(screens).fill('C').join(' '), twice);

    // One screen has already lost the item: its neighbour now sits at the same place and must not be clicked.
    await fresh(`(doc, d) => { (${LIST})(doc); if (d.id === 'desktop') doc.querySelector('#smoke-list li').remove(); }`);
    await click('#smoke-list li:first-child button');
    const kept = await items();
    record('Neighbour is left alone', kept === Array(screens).fill('BC').join(' '), kept + ', Sync log: ' + await tags());

    await fresh('() => {}');
    await page.evaluate(`(async () => { const m = document.querySelector('#match-text'); if (!m.checked) m.click(); await new Promise(r => setTimeout(r, 800)); })()`);
    await click('#cookies button');
    const text = await count(`d => !!d.querySelector('#cookies')`);
    const matching = await page.evaluate(`document.querySelector('#match-text').checked && !!textSalt`);
    await page.evaluate(`document.querySelector('#match-text').checked && document.querySelector('#match-text').click()`);
    record('Cookie banner with Match visible text', matching && text === 0, `option on: ${matching}, banners left: ${text}`);

    // A toggle the page re-renders as a new element is sent once, and ends in the same state everywhere.
    const TOGGLE = `doc => { const box = doc.createElement('div'); box.id = 'smoke-toggle'; box.style.cssText = 'position:fixed;left:0;top:60px;z-index:99'; let on = false, n = 0;
      const draw = () => { box.innerHTML = '<button aria-pressed="' + on + '">Star</button>'; box.dataset.clicks = n; box.firstChild.onclick = () => { on = !on; n++; draw(); }; }; draw(); doc.body.append(box); }`;
    await fresh(TOGGLE); await click('#smoke-toggle button');
    const toggled = await count(`d => d.querySelector('#smoke-toggle button').getAttribute('aria-pressed') === 'true' && d.querySelector('#smoke-toggle').dataset.clicks === '1'`);
    record('Re-rendered toggle', toggled === screens, `on after one click: ${toggled} of ${screens}`);

    await fresh(`doc => { const f = doc.createElement('form'); f.id = 'smoke-form'; f.style.cssText = 'position:fixed;left:0;top:60px;z-index:99'; f.onsubmit = e => e.preventDefault(); f.innerHTML = '<button>Save</button>'; f.firstChild.onclick = () => f.dataset.hit = 1; doc.body.append(f); }`);
    await click('#smoke-form button');
    await click('#cookies button'); // a later entry leaves the note in place
    const hits = await count(`d => d.querySelector('#smoke-form').dataset.hit === '1'`), note = await page.evaluate(`document.querySelector('#log').textContent`);
    record('Log says what stays on one screen', hits === 1 && /stays on this screen/.test(note), `clicked on ${hits}, log: ${note}`);
  } catch (error) { record('Buttons that remove themselves', false, error.message); }
  return out;
}

async function main() {
  const server = await serve();
  const profile = mkdtempSync(join(tmpdir(), 'samestate-smoke-'));
  const { chrome, port } = await launch(profile);
  const errors = [];
  const captures = new Set(['Search every tool','Outline and measurements','Human review and combined results']);
  if (process.env.SMOKE_SHOTS) mkdirSync(process.env.SMOKE_SHOTS,{recursive:true});
  let page;
  try {
    const target = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
    page = new Session(target.webSocketDebuggerUrl);
    await page.open();
    page.on('Runtime.exceptionThrown', ({ exceptionDetails }) => errors.push(exceptionDetails.exception?.description || exceptionDetails.text));
    page.on('Runtime.consoleAPICalled', ({ type, args }) => { if (type === 'error') errors.push('console.error: ' + args.map(a => a.value ?? a.description).join(' ')); });
    await page.send('Runtime.enable');
    await page.send('Page.enable');
    await page.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__smokeRecent=' + (process.env.SMOKE_RECENT === '1') + ';window.__smokeCaptures=' + JSON.stringify(process.env.SMOKE_SHOTS ? [...captures] : []) + ';' + PROBE });
    const url = `http://127.0.0.1:${server.address().port}/?tour-pace=${PACE}`;
    console.log('Playing the guided demo at ' + url);
    await page.send('Page.navigate', { url });

    const start = Date.now();
    let shown = 0, state;
    while (Date.now() - start < TIMEOUT) {
      await new Promise(done => setTimeout(done, 1000));
      state = await page.evaluate('window.__smoke && { done: __smoke.done, results: __smoke.results, capture: __smoke.capture }').catch(() => null);
      for (const r of state?.results.slice(shown) || []) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${String(r.step).padStart(2)} ${r.title.padEnd(30)} ${r.detail}`);
      shown = state?.results.length || shown;
      if (process.env.SMOKE_SHOTS && captures.has(state?.capture)) {
        const shot = await page.send('Page.captureScreenshot',{format:'png'});
        writeFileSync(join(process.env.SMOKE_SHOTS,state.capture.toLowerCase().replaceAll(' ','-')+'.png'),Buffer.from(shot.data,'base64'));
        captures.delete(state.capture);
        await page.evaluate('setTourPaused(false); __smoke.capture=null');
      }

      if (state?.done || errors.length) break;
    }
    const results = state?.results || [];
    if (state?.done) {
      for (const r of [...await page.evaluate(AFTER_TOUR), ...await removedButtons(page)]) {
        console.log(`${r.ok ? 'ok  ' : 'FAIL'}    ${r.title.padEnd(30)} ${r.detail}`);
        results.push(r);
      }
    }
    const failed = results.filter(r => !r.ok);
    if (!state?.done) failed.push({ title: `tour stopped after step ${results.length}` });
    for (const error of errors) failed.push({ title: 'page error: ' + error });
    console.log(`\n${results.length - results.filter(r => !r.ok).length}/${results.length} checks passed in ${Math.round((Date.now() - start) / 1000)}s, ${errors.length} page errors`);
    if (failed.length) {
      console.error('Failures:\n' + failed.map(f => '  - ' + f.title + (f.detail ? ': ' + f.detail : '')).join('\n'));
      process.exitCode = 1;
    }
  } finally {
    page?.ws.close();
    chrome.kill();
    server.closeAllConnections();
    server.close();
    await new Promise(done => setTimeout(done, 300));
    rmSync(profile, { recursive: true, force: true });
  }
}

main().then(() => process.exit(process.exitCode || 0)).catch(error => { console.error(error); process.exit(1); });
