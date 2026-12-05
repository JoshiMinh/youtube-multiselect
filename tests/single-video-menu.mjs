// Offline checks of the native single-video menu against the production bundle.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const bundle = await readFile('.output/chrome-mv3/polymer.js', 'utf8');
const catalog = JSON.parse(await readFile('src/_locales/en/messages.json', 'utf8'));
const messages = Object.fromEntries(Object.entries(catalog).map(([key, value]) => [key, value.message]));
const browser = await chromium.launch({ headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 900, height: 600 } });
  await context.addCookies([{ name: 'SAPISID', value: 'fixture', domain: 'www.youtube.com', path: '/' }]);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('https://www.youtube.com/**', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html>
    <html dark><head><style>
      html { --yt-spec-text-primary:#f1f1f1; --yt-spec-10-percent-layer:rgba(255,255,255,.12); }
      body { background:#0f0f0f; color:#f1f1f1; font:14px Arial,sans-serif; }
      ytd-playlist-video-renderer, yt-lockup-view-model, ytm-shorts-lockup-view-model-v2 { display:block; padding:16px; }
      a { color:inherit; } button { cursor:pointer; } #menu { margin-left:24px; }
      tp-yt-iron-dropdown { display:block; position:absolute; top:180px; right:40px; background:#282828; border-radius:12px; padding:8px 0; }
      tp-yt-iron-dropdown[hidden] { display:none; }
      ytd-menu-popup-renderer, tp-yt-paper-listbox { display:block; }
      tp-yt-paper-listbox > button { display:flex; width:100%; padding:8px 16px; border:0; background:transparent; color:inherit; }
      tp-yt-paper-tooltip { display:none; } yt-icon { display:inline-block; }
    </style></head><body><ytd-app><div id="end" class="ytd-masthead"></div>
      <ytd-browse class="ytd-page-manager" role="main" page-subtype="playlist">
        <ytd-playlist-video-renderer><a href="/watch?v=aaaaaaaaaaa">Legacy video</a><button id="menu">More actions</button></ytd-playlist-video-renderer>
        <yt-lockup-view-model><a href="/watch?v=bbbbbbbbbbb">Modern video</a><button id="menu">More actions</button></yt-lockup-view-model>
        <ytm-shorts-lockup-view-model-v2><a href="/shorts/ccccccccccc">Short video</a><button id="menu">More actions</button></ytm-shorts-lockup-view-model-v2>
        <ytd-channel-renderer><button id="channel-menu">Channel menu</button></ytd-channel-renderer>
      </ytd-browse>
      <ytd-popup-container><tp-yt-iron-dropdown hidden><ytd-menu-popup-renderer><tp-yt-paper-listbox role="menu">
        <button role="menuitem" id="native-save">Save to playlist</button>
      </tp-yt-paper-listbox></ytd-menu-popup-renderer></tp-yt-iron-dropdown></ytd-popup-container>
    </ytd-app></body></html>` }));
  await page.goto('https://www.youtube.com/playlist?list=WL');
  await page.evaluate(() => {
    window.loggedIn = true;
    window.ytcfg = { get: key => ({ LOGGED_IN: window.loggedIn, INNERTUBE_CONTEXT: { client: {} }, INNERTUBE_API_KEY: 'fixture' })[key] };
    document.querySelector('ytd-playlist-video-renderer').data = { videoId:'aaaaaaaaaaa', isPlayable:true };
    window.requests = [];
    window.toasts = [];
    window.fetch = async (url, init) => {
      window.requests.push({ url, body:JSON.parse(init.body) });
      return { ok:!window.failRequests, status:window.failRequests ? 500 : 200, json:async () => ({}) };
    };
    document.querySelector('ytd-popup-container').handleOpenPopupAction = event =>
      window.toasts.push(event.openPopupAction.popup.notificationActionRenderer.responseText.simpleText);
    const dropdown = document.querySelector('tp-yt-iron-dropdown');
    dropdown.close = () => {
      dropdown.hidden = true;
      document.dispatchEvent(new CustomEvent('yt-popup-closed'));
    };
    // Model Polymer's tap selection, which precedes the browser's click event.
    document.querySelector('tp-yt-paper-listbox').addEventListener('tap', () => dropdown.close());
    document.addEventListener('pointerup', event => {
      if (event.target.closest('tp-yt-paper-listbox')) event.target.dispatchEvent(new Event('tap', { bubbles:true }));
    });
    for (const trigger of document.querySelectorAll('#menu, #channel-menu')) trigger.addEventListener('click', () => { dropdown.hidden = false; });
    window.send = (type, value) => dispatchEvent(new CustomEvent('msfy-outer-message', { detail:JSON.stringify({ type, value }) }));
  });
  await page.evaluate(bundle);
  await page.evaluate(messages => { send('data', { messages }); send('options-changed', { callout:100 }); }, messages);
  const like = page.getByRole('menuitem', { name:'Like video', exact:true });
  const dropdown = page.locator('tp-yt-iron-dropdown');
  const open = async tag => {
    await page.locator(`${tag} #menu`).click();
    await like.waitFor();
    assert.equal(await like.count(), 1, 'only one Like item per popup');
  };
  const result = async (count, expectedId) => {
    await page.waitForFunction(count => window.requests.length === count && window.toasts.length === count, count);
    assert.equal(await dropdown.isVisible(), false, 'native dropdown closes after liking');
    const request = await page.evaluate(() => window.requests.at(-1));
    assert.ok(request.url.includes('/youtubei/v1/like/like?'));
    assert.deepEqual(request.body.target, { videoId:expectedId });
  };

  // Enabled immediately, before the user turns on Multiselect.
  await open('ytd-playlist-video-renderer');
  const appearance = await like.evaluate(node => {
    const style = getComputedStyle(node), parent = getComputedStyle(node.parentElement);
    return { first:node === node.parentElement.firstElementChild, color:style.color, parentColor:parent.color,
      height:node.getBoundingClientRect().height, overflow:node.parentElement.scrollWidth > node.parentElement.clientWidth };
  });
  assert.equal(appearance.first, true, 'Like belongs in the first menu section');
  assert.equal(appearance.color, appearance.parentColor, 'Like inherits the native menu text color');
  assert.equal(appearance.height, 36, 'Like uses the native row height');
  assert.equal(appearance.overflow, false, 'Like does not add horizontal scrolling');
  assert.equal(await page.locator('[id="msfy-video-checkbox"]').first().isVisible(), false);
  await like.click();
  await result(1, 'aaaaaaaaaaa');
  assert.equal(await page.evaluate(() => window.toasts.at(-1)), 'Like video (1)');
  assert.equal(await page.locator('ytd-playlist-video-renderer #menu').evaluate(node => node === document.activeElement), true);

  // Reusing the popup for a different card must target that card, including Shorts.
  await open('yt-lockup-view-model');
  await like.click();
  await result(2, 'bbbbbbbbbbb');
  await open('ytm-shorts-lockup-view-model-v2');
  await page.locator('#native-save').focus();
  await page.keyboard.press('ArrowDown');
  await like.evaluate(node => { if (node !== document.activeElement) throw new Error('Like item is unreachable with ArrowDown'); });
  await page.keyboard.press('ArrowUp');
  assert.equal(await page.locator('#native-save').evaluate(node => node === document.activeElement), true);
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await result(3, 'ccccccccccc');

  // Liking a single video must not like or clear the checked selection.
  await page.locator('[id^="msfy-toggle-bar-button-"] > yt-icon-button').click();
  await page.locator('ytd-playlist-video-renderer [id="msfy-video-checkbox"]').locator('..').click();
  await page.locator('[id^="msfy-toggle-bar-button-"] > yt-icon-button').click();
  await open('yt-lockup-view-model');
  await like.click();
  await result(4, 'bbbbbbbbbbb');
  assert.equal(await page.locator('[id="msfy-video-checkbox"][checked]').count(), 1);

  await page.evaluate(() => { window.failRequests = true; });
  await open('yt-lockup-view-model');
  await like.click();
  await result(5, 'bbbbbbbbbbb');
  assert.equal(await page.evaluate(() => window.toasts.at(-1)), 'Like video (0/1)', 'failed request reports failure');

  await page.evaluate(() => { window.loggedIn = false; });
  await page.locator('yt-lockup-view-model #menu').click();
  await page.waitForTimeout(50);
  assert.equal(await like.count(), 0, 'signed-out menus do not offer a Like action');
  await page.evaluate(() => { window.loggedIn = true; document.querySelector('tp-yt-iron-dropdown').close(); });
  await open('yt-lockup-view-model');
  await page.evaluate(() => document.dispatchEvent(new Event('yt-navigate-start')));
  assert.equal(await like.count(), 0, 'navigation clears the previous video');
  await page.locator('#channel-menu').click();
  await page.waitForTimeout(50);
  assert.equal(await like.count(), 0, 'channel menus cannot inherit a video Like action');

  await open('yt-lockup-view-model');
  await page.setViewportSize({ width:320, height:600 });
  const bounds = await like.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 320, 'menu item fits a narrow viewport');
  await dropdown.screenshot({ path:'test-results/single-video-menu.png' });
  await page.evaluate(() => send('destroy'));
  assert.equal(await like.count(), 0, 'runtime teardown removes the injected item');
  await page.evaluate(bundle);
  await page.evaluate(messages => { send('data', { messages }); send('options-changed', { callout:100 }); }, messages);
  await open('yt-lockup-view-model');
  await like.click();
  await result(6, 'bbbbbbbbbbb');
  assert.deepEqual(errors, []);
  await context.close();
  console.log('Single-video menu: default availability, row targeting, keyboard, selection, errors, and cleanup passed.');
} finally {
  await browser.close();
}
