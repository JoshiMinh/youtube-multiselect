import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, rmdir, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'wxt';

const repository = fileURLToPath(new URL('../../', import.meta.url));
const marker = 'development-reload-regression';
const reportPath = path.join(repository, '.output/validation/development-reload.json');

async function checkReload() {
  // A separate project prevents probes or cleanup from overwriting working source.
  // Staying beneath the repo lets Node resolve the installed dependencies
  // without copying node_modules or requiring Windows symlink privileges.
  const validationDirectory = path.join(repository, '.output/validation');
  await mkdir(validationDirectory, { recursive: true });
  const project = await mkdtemp(path.join(validationDirectory, 'development-project-'));
  const previousDirectory = process.cwd();
  const results = [], logs = [];
  let server, context, failure;
  const record = message => { results.push(message); console.log(`PASS: ${message}`); };
  async function waitFor(label, check) {
    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      try { if (await check()) return; } catch {
        // Worker/page contexts may disappear briefly while the extension reloads.
      }
      await delay(100);
    }
    throw new Error(`Timed out: ${label}\n${logs.slice(-12).join('\n')}`);
  }

  try {
    for (const file of ['entrypoints', 'src', 'assets', 'package.json', 'tsconfig.json', 'wxt.config.ts']) {
      await cp(path.join(repository, file), path.join(project, file), { recursive: true });
    }
    process.chdir(project);
    const runtimePath = path.join(project, 'src/polymer/playlist-view.js');
    const localePath = path.join(project, 'src/_locales/en/messages.json');
    const runtime = await readFile(runtimePath), locale = await readFile(localePath);
    server = await createServer({ root: project, webExt: { disabled: true }, dev: { server: { host: '127.0.0.1' } } });
    await server.start();

    const extension = path.join(project, '.output/chrome-mv3-dev');
    context = await chromium.launchPersistentContext('', {
      channel: 'chromium', headless: true,
      args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
    });
    context.on('console', message => logs.push(message.text()));
    let workerStarts = 0;
    context.on('serviceworker', () => workerStarts++);

    // Sideloading alone can work initially but Chrome disables the extension on
    // runtime.reload() unless Developer mode is enabled. Use its normal UI.
    const extensionsPage = await context.newPage();
    await extensionsPage.goto('chrome://extensions/');
    const developerMode = extensionsPage.getByLabel('Developer mode', { exact: true });
    if (!(await developerMode.isChecked())) await developerMode.click();
    await extensionsPage.getByRole('button', { name: 'Load unpacked', exact: true }).waitFor();
    assert.ok(await developerMode.isChecked());
    await extensionsPage.close();
    record('Isolated profile enables Developer mode before testing extension reload');

    const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker');
    await worker.evaluate(() => chrome.storage.local.set({ callout: 100 }));
    await context.route('https://www.youtube.com/**', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><html><head><style>
      yt-lockup-view-model {display:block; width:200px; height:160px}
      yt-thumbnail-view-model {display:block; width:200px; height:112px}
      tp-yt-paper-tooltip {display:none}
      </style></head><body><ytd-app><div id="end" class="ytd-masthead"></div>
      <ytd-browse class="ytd-page-manager" role="main" page-subtype="playlist"><ytd-rich-item-renderer>
      <yt-lockup-view-model><a href="/watch?v=aaaaaaaaaaa"><yt-thumbnail-view-model></yt-thumbnail-view-model></a><h3>Fixture video</h3></yt-lockup-view-model>
      </ytd-rich-item-renderer></ytd-browse><ytd-popup-container></ytd-popup-container></ytd-app></body></html>` }));
    await context.addInitScript(() => { window.ytcfg = { get: key => key === 'LOGGED_IN' }; });
    const page = await context.newPage();
    page.on('pageerror', error => logs.push(`ERROR: ${error.message}`));
    await page.goto('https://www.youtube.com/playlist?list=fixture');
    const toggle = page.locator('[id^="msfy-toggle-bar-button-"] > yt-icon-button');
    const boxes = page.locator('[id="msfy-video-checkbox"]');
    await toggle.waitFor();
    await toggle.click();
    await boxes.locator('..').click();
    assert.equal(await page.locator('[id="msfy-video-checkbox"][checked]').count(), 1);
    record('Development extension loads and selects a local fixture video');

    const signature = 'export function createPlaylistView({ window, document, isMusic, pageSelector, checkboxSelector, selectedSelector }) {';
    const changed = runtime.toString().replace(signature, `${signature}\n  console.debug('${marker}');`);
    assert.notEqual(changed, runtime.toString());
    await writeFile(runtimePath, changed);
    await waitFor('rebuilt runtime executes after automatic reload', () => logs.includes(marker));
    await waitFor('one runtime after reload', async () => await toggle.count() === 1 && await boxes.count() === 1);
    await toggle.click();
    await boxes.locator('..').click();
    assert.equal(await page.locator('[id="msfy-video-checkbox"][checked]').count(), 1);
    record('Runtime changes execute automatically and selection still works without duplicate controls');

    const readName = async () => {
      const current = context.serviceWorkers().find(worker => worker.url().startsWith('chrome-extension://'));
      return current?.evaluate(() => chrome.i18n.getMessage('extensionName'));
    };
    const changedLocale = JSON.parse(locale.toString());
    changedLocale.extensionName.message += ` ${marker}`;
    await writeFile(localePath, JSON.stringify(changedLocale, null, 2));
    await waitFor('updated browser locale after reload', async () => (await readName())?.includes(marker));
    record('Locale changes reload the extension and reach browser i18n');

    await writeFile(runtimePath, runtime);
    await writeFile(localePath, locale);
    await waitFor('restored locale', async () => (await readName()) === JSON.parse(locale.toString()).extensionName.message);
    await waitFor('restored runtime', async () => !(await readFile(path.join(extension, 'polymer.js'), 'utf8')).includes(marker) &&
      await toggle.count() === 1 && await boxes.count() === 1);
    assert.ok((await readFile(runtimePath)).equals(runtime));
    assert.ok((await readFile(localePath)).equals(locale));
    assert.equal(logs.filter(message => message.startsWith('ERROR:')).length, 0, logs.join('\n'));
    record('Restored runtime and locale reload cleanly without page errors');

    const addedLocale = path.join(project, 'src/_locales/en_GB');
    const addedOutput = path.join(extension, '_locales/en_GB');
    let beforeWorkers = workerStarts;
    await mkdir(addedLocale);
    await writeFile(path.join(addedLocale, 'messages.json'), locale);
    await waitFor('new locale copied and extension reloaded', async () =>
      (await readFile(path.join(addedOutput, 'messages.json'))).equals(locale) && workerStarts > beforeWorkers);
    beforeWorkers = workerStarts;
    await unlink(path.join(addedLocale, 'messages.json'));
    await rmdir(addedLocale);
    await waitFor('removed locale directory and extension reload', async () =>
      await stat(addedOutput).then(() => false, error => error.code === 'ENOENT') && workerStarts > beforeWorkers);
    await waitFor('extension remains usable after locale removal', async () =>
      (await readName()) === JSON.parse(locale.toString()).extensionName.message);
    record('Adding and removing a locale leaves no empty output catalog and reloads successfully');

    // WXT normally closes its browser before rebuilding the output directory.
    // Close our separately managed profile too, releasing Windows locale locks.
    await context.close();
    context = undefined;
    await server.restart();
    let restartReloads = 0;
    const send = server.ws.send.bind(server.ws);
    server.ws.send = (...args) => {
      if (args[0] === 'wxt:reload-extension') restartReloads++;
      return send(...args);
    };
    const afterRestart = JSON.parse(locale.toString());
    afterRestart.extensionName.message += ` ${marker}-restart`;
    await writeFile(localePath, JSON.stringify(afterRestart, null, 2));
    await waitFor('locale watcher after server restart', async () =>
      (await readFile(path.join(extension, '_locales/en/messages.json'), 'utf8')).includes(`${marker}-restart`));
    assert.ok(restartReloads > 0);
    await writeFile(localePath, locale);
    await waitFor('original locale after server restart', async () =>
      (await readFile(path.join(extension, '_locales/en/messages.json'))).equals(locale));
    record('Locale copying and reload signals still work after restarting WXT');
  } catch (error) {
    failure = error.message;
    throw error;
  } finally {
    try { if (context) await context.close(); }
    finally {
      try { if (server) await server.stop(); }
      finally {
        process.chdir(previousDirectory);
        await mkdir(path.dirname(reportPath), { recursive: true });
        await writeFile(reportPath, JSON.stringify({ results, failure, logs }, null, 2));
        assert.equal(path.dirname(path.resolve(project)), path.resolve(validationDirectory));
        assert.ok(path.basename(project).startsWith('development-project-'));
        await rm(project, { recursive: true, force: true });
      }
    }
  }
}

try { await checkReload(); process.exit(0); }
catch (error) { console.error(error); process.exit(1); }
