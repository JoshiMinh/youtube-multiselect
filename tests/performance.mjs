// Count extension work rather than asserting machine-dependent wall-clock times.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const baseline = process.env.PERF_BASELINE;
const bundle = await readFile(baseline || '.output/chrome-mv3/polymer.js', 'utf8');
const messages = Object.fromEntries(Object.entries(JSON.parse(await readFile('src/_locales/en/messages.json', 'utf8'))).map(([key, value]) => [key, value.message]));
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width:1280, height:800 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => route.fulfill({ contentType:'text/html', body:`<!doctype html><style>
    yt-lockup-view-model { display:block; position:relative; width:200px; height:140px; }
    yt-thumbnail-view-model { display:block; width:200px; height:112px; }
    tp-yt-paper-tooltip { display:none; }
  </style><ytd-app><div id="end" class="ytd-masthead"></div><ytd-browse class="ytd-page-manager" role="main" page-subtype="playlist"><div id="rows"></div></ytd-browse><div id="player-chrome"></div><ytd-popup-container></ytd-popup-container></ytd-app>` }));
  await page.goto('https://www.youtube.com/playlist?list=fixture');
  await page.evaluate(() => {
    window.ytcfg = { get: () => false };
    // YouTube defines legacy elements even on pages with none mounted. Waiting
    // for those elements must not create extra full-page scans during playback.
    for (const tag of ['ytd-video-renderer', 'ytd-compact-video-renderer', 'ytd-grid-video-renderer']) {
      customElements.define(tag, class extends HTMLElement {});
    }
    window.addRow = index => {
      const row = document.createElement('yt-lockup-view-model');
      row.dataset.index = index;
      const link = document.createElement('a'); link.href = `/watch?v=${String(index).padStart(11, 'a')}`;
      link.append(document.createElement('yt-thumbnail-view-model'));
      row.append(link); document.querySelector('#rows').append(row);
      return row;
    };
    for (let i = 0; i < 500; i++) addRow(i);
    window.send = (type, value) => dispatchEvent(new CustomEvent('msfy-outer-message', { detail:JSON.stringify({ type, value }) }));
    window.work = { scans:0, geometry:0 };
    const scan = Document.prototype.querySelectorAll;
    Document.prototype.querySelectorAll = function (...args) { work.scans++; return scan.apply(this, args); };
    const find = Element.prototype.querySelector;
    Element.prototype.querySelector = function (...args) {
      if (this === document.documentElement || this === document.body) work.scans++;
      return find.apply(this, args);
    };
    for (const name of ['getBoundingClientRect', 'getClientRects']) {
      const original = Element.prototype[name];
      Element.prototype[name] = function (...args) {
        if (this.matches('yt-lockup-view-model, yt-thumbnail-view-model')) work.geometry++;
        return original.apply(this, args);
      };
    }
    window.frames = async (count = 6) => { for (let i = 0; i < count; i++) await new Promise(requestAnimationFrame); };
    window.resetWork = () => { work.scans = work.geometry = 0; };
  });
  await page.evaluate(bundle);
  await page.evaluate(messages => { send('data', { messages }); send('options-changed', { callout:100 }); }, messages);
  await page.evaluate(() => frames(10));
  const measure = async run => {
    await page.evaluate(() => resetWork());
    await page.evaluate(run);
    await page.evaluate(() => frames());
    return page.evaluate(() => ({ ...work }));
  };
  const unrelated = await measure(async () => {
    const chrome = document.querySelector('#player-chrome');
    for (let i = 0; i < 12; i++) {
      chrome.replaceChildren(document.createElement('span'));
      chrome.firstChild.textContent = `Playback ${i}`;
      await frames(2);
    }
  });
  const resize = await measure(() => { document.querySelector('yt-thumbnail-view-model').style.height = '90px'; });
  const append = await measure(() => { addRow(500); });
  const wrapper = page.locator('[data-index="500"] > [id^="msfy-wrapper"], [data-index="500"] > :has(> #msfy-video-checkbox)');
  assert.equal(await wrapper.count(), 1, 'new rows get one selectable wrapper');
  await page.evaluate(() => { send('options-changed', { showVideoIndex:true }); return frames(); });
  const indexedResize = await measure(() => { document.querySelector('yt-thumbnail-view-model').style.height = '96px'; });
  const popup = await measure(() => { document.querySelector('ytd-popup-container').append(document.createElement('ytd-menu-popup-renderer')); });
  console.log(`${baseline ? 'Baseline' : 'Optimized'} (500 cards):`, JSON.stringify({ unrelated, resize, append, indexedResize, popup }));
  if (!baseline) {
    assert.equal(unrelated.scans, 0, 'unrelated playback updates never scan the document');
    assert.equal(unrelated.geometry, 0, 'unrelated playback updates never measure cards');
    assert.ok(resize.geometry <= 8, 'a single thumbnail resize measures only that card');
    assert.ok(append.geometry <= 12, 'one appended card does not measure existing cards');
    assert.ok(indexedResize.geometry <= 8, 'index badges update without measuring the rest of the list');
    assert.deepEqual(popup, { scans:0, geometry:0 }, 'native popup changes do not rescan cards');
  }
  await page.evaluate(() => send('destroy'));
  const afterDestroy = await measure(() => { addRow(501); });
  assert.deepEqual(afterDestroy, { scans:0, geometry:0 }, 'teardown stops all observer work');
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
