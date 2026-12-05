import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const bundle = await readFile('.output/chrome-mv3/polymer.js', 'utf8');
const messages = Object.fromEntries(Object.entries(JSON.parse(await readFile('src/_locales/en/messages.json', 'utf8'))).map(([key, entry]) => [key, entry.message]));
const browser = await chromium.launch({ headless:true });
try {
  for (const layout of ['legacy', 'rich', 'section']) {
    const modern = layout !== 'legacy';
    const context = await browser.newContext({ viewport:{ width:1000, height:700 } });
    await context.addCookies([{ name:'SAPISID', value:'fixture', domain:'www.youtube.com', path:'/' }]);
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => route.fulfill({ contentType:'text/html', body:`<!doctype html><html dark><head><style>
      html { --paper-listbox-color:#f1f1f1; --primary-text-color:#f1f1f1; }
      body { margin:24px; background:#0f0f0f; color:#f1f1f1; font:14px Arial; min-height:2000px; }
      #rows { width:min(640px, calc(100% - 48px)); margin-inline-start:48px; } [data-id] { display:block; position:relative; height:100px; color:#000; }
      yt-lockup-view-model { display:block; height:100px; } a { display:block; color:#f1f1f1; padding:20px 40px; }
      yt-thumbnail-view-model { display:block; width:100px; height:56px; background:#333; }
      tp-yt-paper-tooltip { display:none; } yt-icon-button { display:inline-block; width:24px; height:24px; }
      .native-trigger { position:absolute; right:16px; top:40px; }
      tp-yt-iron-dropdown { display:block; position:fixed; right:24px; top:80px; width:240px; padding:8px 0; border-radius:12px; background:#282828; }
      tp-yt-iron-dropdown[hidden] { display:none; }
      tp-yt-paper-listbox { display:block; color:#f1f1f1; }
      #end { height:30px; }
    </style></head><body><ytd-app><div id="end" class="ytd-masthead"></div><ytd-browse class="ytd-page-manager" role="main" page-subtype="playlist"><yt-item-section-renderer><div id="rows"></div></yt-item-section-renderer></ytd-browse><ytd-popup-container><tp-yt-iron-dropdown hidden><ytd-menu-popup-renderer><tp-yt-paper-listbox role="menu"></tp-yt-paper-listbox></ytd-menu-popup-renderer></tp-yt-iron-dropdown></ytd-popup-container></ytd-app></body></html>` }));
    await page.goto('https://www.youtube.com/playlist?list=LL');
    await page.evaluate(({ modern, layout }) => {
      window.serverOrder = ['aaaaaaaaaaa','bbbbbbbbbbb','ccccccccccc','ddddddddddd'];
      window.loaded = 3;
      const dropdown = document.querySelector('tp-yt-iron-dropdown');
      dropdown.close = () => { dropdown.hidden = true; document.dispatchEvent(new Event('yt-popup-closed')); };
      const host = document.querySelector('ytd-browse');
      window.raw = () => ({ header:{ playlistHeaderRenderer:{ playlistId:'LL' } }, contents:{ twoColumnBrowseResultsRenderer:{ tabs:[{ tabRenderer:{ content:{ playlistVideoListRenderer:{ contents:[
        ...serverOrder.slice(0, loaded).map(videoId => ({ playlistVideoRenderer:{ videoId } })),
        ...(loaded < serverOrder.length ? [{ continuationItemRenderer:{ continuationEndpoint:{ continuationCommand:{ token:'next' } } } }] : []),
      ] } } } }] } } });
      host.__data = { data:raw() };
      Object.defineProperty(host, 'data', { set(value) { this.__data.data = value; } });
      window.appendRow = id => {
        const row = document.createElement(layout === 'section' ? 'div' : modern ? 'ytd-rich-item-renderer' : 'ytd-playlist-video-renderer');
        row.dataset.id = id;
        const content = modern ? document.createElement('yt-lockup-view-model') : row;
        const link = document.createElement('a'); link.href = `/watch?v=${id}`; link.textContent = `Video ${id[0]}`;
        content.append(link);
        const menu = document.createElement('button'); menu.className = 'native-trigger'; menu.textContent = 'More actions';
        menu.addEventListener('click', () => { dropdown.hidden = false; });
        content.append(menu);
        if (modern) { const thumbnail = document.createElement('yt-thumbnail-view-model'); content.append(thumbnail); row.append(content); }
        else row.data = { videoId:id, isPlayable:true };
        document.querySelector('#rows').append(row);
      };
      serverOrder.slice(0, loaded).forEach(appendRow);
      addEventListener('scroll', () => {
        if (window.allowLoad && loaded < serverOrder.length) {
          serverOrder.slice(loaded).forEach(appendRow);
          loaded = serverOrder.length;
          host.__data.data = raw();
        }
      });
      window.ytcfg = { get:key => ({ LOGGED_IN:true, INNERTUBE_CONTEXT:{ client:{} }, INNERTUBE_API_KEY:'fixture' })[key] };
      window.requests = []; window.toasts = [];
      document.querySelector('ytd-popup-container').handleOpenPopupAction = event => toasts.push(event.openPopupAction.popup.notificationActionRenderer.responseText.simpleText);
      window.fetch = async (url, init) => {
        const body = JSON.parse(init.body);
        requests.push({ url, body });
        if (window.pauseNextRequest) {
          window.pauseNextRequest = false;
          await new Promise(resolve => { window.releaseRequest = resolve; });
        }
        if (url.includes('/like/removelike')) {
          if (window.pauseRemovals) await new Promise(resolve => window.pendingRemovals.push(resolve));
          if (window.failRemove || window.failRemoveIds?.includes(body.target.videoId)) return { ok:false, status:500, json:async () => ({}) };
          serverOrder = serverOrder.filter(id => id !== body.target.videoId);
        } else if (url.includes('/like/like')) {
          if (window.failLikeOnce) { window.failLikeOnce = false; return { ok:false, status:500, json:async () => ({}) }; }
          serverOrder = [body.target.videoId, ...serverOrder.filter(id => id !== body.target.videoId)];
        }
        return { ok:true, json:async () => url.includes('/browse?') ? raw() : {} };
      };
      window.send = (type, value) => dispatchEvent(new CustomEvent('msfy-outer-message', { detail:JSON.stringify({ type, value }) }));
    }, { modern, layout });
    const geometry = () => [...document.querySelectorAll('#rows > [data-id]')].map(row => ({
      id:row.dataset.id, width:row.getBoundingClientRect().width, height:row.getBoundingClientRect().height,
      link:row.querySelector('a').getBoundingClientRect().toJSON(),
      thumbnail:row.querySelector('yt-thumbnail-view-model')?.getBoundingClientRect().toJSON(),
    }));
    const originalGeometry = await page.evaluate(geometry);
    await page.evaluate(() => {
      window.activeDragListeners = new Set();
      const add = document.addEventListener, remove = document.removeEventListener;
      document.addEventListener = function (name, listener, options) {
        if (name === 'pointermove' && options?.passive === false) activeDragListeners.add(listener);
        return add.call(this, name, listener, options);
      };
      document.removeEventListener = function (name, listener, options) {
        if (name === 'pointermove') activeDragListeners.delete(listener);
        return remove.call(this, name, listener, options);
      };
    });
    await page.evaluate(bundle);
    await page.evaluate(messages => { send('data', { messages }); send('options-changed', { callout:100 }); }, messages);
    const row = letter => page.locator(`[data-id="${letter.repeat(11)}"]`);
    const handle = letter => row(letter).locator('.msfy-liked-drag-handle');
    const ids = letters => [...letters].map(letter => letter.repeat(11));
    const settled = async expected => {
      await page.waitForFunction(expected => JSON.stringify(serverOrder) === JSON.stringify(expected) && !document.querySelector('[aria-busy="true"]'), ids(expected));
      assert.deepEqual(await page.locator('#rows > [data-id]').evaluateAll(rows => rows.map(row => row.dataset.id)), ids(expected).slice(0, await page.evaluate(() => loaded)));
    };
    await handle('b').waitFor();
    assert.equal(await page.evaluate(() => activeDragListeners.size), 0, 'idle pages have no blocking drag movement listener');
    assert.equal(await page.locator('.msfy-liked-drag-handle').count(), 3, 'dragging is available without Multiselect');
    assert.deepEqual(await page.evaluate(geometry), originalGeometry, 'drag handles preserve every row, link, and thumbnail position');
    assert.equal(await handle('b').evaluate(node => getComputedStyle(node).opacity), '0', 'grips stay out of the way until hover or focus');
    await row('b').hover();
    const grip = await handle('b').evaluate(node => ({ color:getComputedStyle(node).color, opacity:getComputedStyle(node).opacity,
      width:node.getBoundingClientRect().width, height:node.getBoundingClientRect().height, left:node.getBoundingClientRect().left }));
    assert.equal(grip.color, 'rgb(170, 170, 170)', 'dark theme has readable grips without legacy YouTube color variables');
    assert.equal(grip.opacity, '1');
    assert.equal(grip.width, 28); assert.equal(grip.height, 32); assert.ok(grip.left >= 0);
    await page.evaluate(() => document.documentElement.removeAttribute('dark'));
    assert.equal(await handle('b').evaluate(node => getComputedStyle(node).color), 'rgb(96, 96, 96)', 'light theme has readable grips too');
    await page.evaluate(() => document.documentElement.setAttribute('dark', ''));
    await row('b').locator('.native-trigger').click();
    await page.getByRole('menuitem', { name:'Like video', exact:true }).waitFor();
    assert.equal(await page.getByRole('menuitem', { name:'Like video', exact:true }).count(), 1);
    await page.evaluate(() => { window.pauseNextRequest = true; });
    await page.getByRole('menuitem', { name:messages.moveUp, exact:true }).click();
    assert.deepEqual(await page.locator('#rows > [data-id]').evaluateAll(rows => rows.map(row => row.dataset.id)), ids('bac'), 'drop is visible before the network request finishes');
    await page.waitForFunction(() => Boolean(window.releaseRequest));
    assert.deepEqual(await page.evaluate(() => serverOrder), ids('abcd'), 'the UI does not wait for server re-likes');
    await handle('b').focus();
    await page.keyboard.press('ArrowDown');
    assert.deepEqual(await page.locator('#rows > [data-id]').evaluateAll(rows => rows.map(row => row.dataset.id)), ids('abc'), 'another move is accepted while the first save is in flight');
    await page.keyboard.press('ArrowUp');
    await page.evaluate(() => window.releaseRequest());
    await settled('bacd');
    assert.equal(await page.evaluate(() => requests.filter(request => request.url.includes('/like/')).length), 2, 'moving to top only re-likes the moved item');
    await handle('b').focus(); await page.keyboard.press('ArrowDown'); await settled('abcd');
    assert.equal(await handle('b').evaluate(node => node === document.activeElement), true, 'keyboard focus survives a move');
    await page.keyboard.press('ArrowUp'); await settled('bacd');

    // Pointer dragging moves down after the third row without a native drag ghost.
    await page.evaluate(() => { window.failLikeOnce = true; });
    await handle('b').dragTo(row('c'), { targetPosition:{ x:100, y:90 } });
    await settled('acbd');
    assert.equal(await page.evaluate(() => new Set(serverOrder).size), 4, 'a retried like keeps every video liked');
    assert.equal(await page.locator('[data-msfy-drop]').count(), 0);

    // Enable Multiselect and exercise each newly available Liked Videos action.
    await page.locator('[id^="msfy-toggle-bar-button-"] > yt-icon-button').click();
    assert.equal(await page.evaluate(() => requests.filter(request => request.url.includes('/browse?')).length), 0, 'successful moves never reload the list or reset scroll');
    const select = async letter => {
      if (await page.locator('[id="msfy-video-checkbox"][checked]').count()) await page.locator('[id^="msfy-bar-"] #unselect').click();
      await row(letter).locator('[id="msfy-video-checkbox"]').locator('..').click();
    };
    const action = async name => {
      await page.locator('[id^="msfy-bar-"] #menu').click();
      await page.locator(`#msfy-action-${name}`).click();
    };
    await select('c'); await action('move-up'); await settled('cabd');
    await select('c'); await action('move-down'); await settled('acbd');
    await select('b'); await action('move-to-top'); await settled('bacd');

    // Bottom must load the last page rather than stop at the last visible item.
    await page.evaluate(() => { window.allowLoad = true; });
    await select('b'); await action('move-to-bottom'); await settled('acdb');
    assert.equal(await page.locator('.msfy-liked-drag-handle').count(), 4);

    await page.evaluate(() => { window.failRemove = true; });
    await select('b'); await action('move-to-top');
    await page.waitForFunction(() => toasts.at(-1)?.startsWith('HTTP 500') && !document.querySelector('[aria-busy="true"]'));
    await settled('acdb');
    await page.evaluate(() => { window.failRemove = false; });

    // Keyboard reordering works with selection mode active as well.
    await handle('b').focus(); await page.keyboard.press('Home'); await settled('bacd');
    await page.locator('[id^="msfy-toggle-bar-button-"] > yt-icon-button').click();
    await page.locator('#rows').screenshot({ path:`test-results/liked-dragging-${modern ? 'modern' : 'legacy'}.png` });
    if (layout === 'section') {
      await page.evaluate(() => {
        for (let index = 0; index < 300; index++) {
          const id = String(index).padStart(11, '0');
          serverOrder.push(id); appendRow(id);
        }
        loaded = serverOrder.length;
      });
      await page.waitForFunction(() => document.querySelectorAll('.msfy-liked-drag-handle').length === 304);
      await handle('b').hover();
      const source = await handle('b').boundingBox(), target = await row('c').boundingBox();
      const requestsBeforeCancel = await page.evaluate(() => requests.length);
      await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
      await page.mouse.down();
      assert.equal(await page.evaluate(() => activeDragListeners.size), 1, 'the movement listener exists only during a drag');
      await page.mouse.move(target.x + 60, target.y + 70);
      await page.waitForFunction(() => Boolean(document.querySelector('[data-msfy-drop]')));
      await page.evaluate(() => {
        window.dragLayoutReads = 0; window.dragIndicatorChanges = 0;
        const original = Element.prototype.getClientRects;
        Element.prototype.getClientRects = function (...args) { dragLayoutReads++; return original.apply(this, args); };
        const observer = new MutationObserver(records => { dragIndicatorChanges += records.length; });
        observer.observe(document.querySelector('#rows'), { subtree:true, attributes:true, attributeFilter:['data-msfy-drop'] });
        window.restoreDragProbe = () => { Element.prototype.getClientRects = original; observer.disconnect(); };
      });
      for (let step = 0; step < 20; step++) {
        await page.mouse.move(target.x + 60 + step, target.y + 70);
        await page.evaluate(() => document.querySelector('#end').append(document.createTextNode('')));
      }
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.evaluate(() => dragLayoutReads), 0, 'moving across a 304-item list never rescans checkbox visibility');
      assert.equal(await page.evaluate(() => dragIndicatorChanges), 0, 'staying over the same drop position does not flicker its indicator');
      await page.evaluate(() => restoreDragProbe());
      await page.keyboard.press('Escape');
      await page.mouse.up();
      assert.equal(await page.evaluate(() => activeDragListeners.size), 0, 'cancelling removes the movement listener');
      assert.equal(await page.locator('[data-msfy-dragging], [data-msfy-drop], .msfy-liked-drag-preview').count(), 0, 'Escape removes every drag visual');
      assert.equal(await page.evaluate(() => requests.length), requestsBeforeCancel, 'cancelling does not change any likes');
    }
    // Bulk tools preserve the selected block, work without playlist-item IDs,
    // and leave all unselected rows in place.
    const countBeforeBulk = await page.locator('#rows > [data-id]').count();
    await page.evaluate(() => {
      send('options-changed', { noRemovalConfirmation:true });
      const details = { a:[40,'Alpha','2020-01-01'], b:[10,'Beta','2021-01-01'], c:[30,'Beta','2019-01-01'], d:[20,'Alpha','2022-01-01'] };
      for (const [letter, [lengthSeconds, channel, publishDate]] of Object.entries(details)) {
        const outer = document.querySelector(`[data-id="${letter.repeat(11)}"]`);
        const row = outer.querySelector('yt-lockup-view-model') || outer;
        row.data = { ...(row.data ?? {}), videoId:letter.repeat(11), isPlayable:true, lengthSeconds, publishDate, shortBylineText:{ simpleText:channel } };
      }
    });
    await page.locator('[id^="msfy-toggle-bar-button-"] > yt-icon-button').click();
    if (await page.locator('[id="msfy-video-checkbox"][checked]').count()) await page.locator('[id^="msfy-bar-"] #unselect').click();
    for (const letter of 'abcd') await row(letter).locator('[id="msfy-video-checkbox"]').locator('..').click();
    const settledFirst = async letters => {
      await page.waitForFunction(expected => !document.querySelector('[aria-busy="true"]') && JSON.stringify(serverOrder.slice(0, expected.length)) === JSON.stringify(expected), ids(letters));
      assert.deepEqual(await page.locator('#rows > [data-id]').evaluateAll((rows, count) => rows.slice(0,count).map(row => row.dataset.id), letters.length), ids(letters));
    };
    await action('sort-duration-asc'); await settledFirst('bdca');
    assert.equal(await page.locator('[id="msfy-video-checkbox"][checked]').count(), 4, 'sorting retains the bulk selection');
    await action('flip-list'); await settledFirst('acdb');
    await action('group-by-channel'); await settledFirst('adcb');
    await action('sort-date-asc'); await settledFirst('cabd');
    await page.evaluate(() => { window.pauseNextRequest = true; window.releaseRequest = undefined; });
    await action('flip-list');
    await page.waitForFunction(() => Boolean(window.releaseRequest));
    const status = page.locator('.msfy-liked-progress');
    await status.waitFor();
    await page.setViewportSize({ width:320, height:700 });
    const statusBounds = await status.boundingBox();
    assert.ok(statusBounds.x >= 0 && statusBounds.x + statusBounds.width <= 320, 'bulk progress fits a narrow viewport');
    await page.setViewportSize({ width:1000, height:700 });
    await status.screenshot({ path:`test-results/liked-bulk-progress-${layout}.png` });
    await status.getByRole('button', { name:messages.cancel, exact:true }).click();
    await page.evaluate(() => window.releaseRequest());
    await settledFirst('acbd');
    assert.equal(await status.count(), 0, 'cancelled reorder settles its current pair and clears progress');
    assert.equal(await page.locator('#rows > [data-id]').count(), countBeforeBulk);

    await select('a');
    for (const letter of 'bd') await row(letter).locator('[id="msfy-video-checkbox"]').locator('..').click();
    await page.evaluate(() => { window.pauseRemovals = true; window.pendingRemovals = []; window.failRemoveIds = ['bbbbbbbbbbb']; });
    await action('remove-videos');
    await page.waitForFunction(() => window.pendingRemovals.length === 3);
    await status.waitFor();
    assert.equal(await page.locator('#rows > [data-id]').count(), countBeforeBulk, 'rows stay visible until their removal succeeds');
    await page.evaluate(() => { window.pauseRemovals = false; for (const release of pendingRemovals) release(); });
    await page.waitForFunction(count => document.querySelectorAll('#rows > [data-id]').length === count && !document.querySelector('.msfy-liked-progress'), countBeforeBulk - 2);
    assert.equal(await row('a').count(), 0);
    assert.equal(await row('d').count(), 0);
    assert.equal(await row('b').count(), 1, 'failed removals retain the row');
    assert.equal(await row('b').locator('[id="msfy-video-checkbox"]').getAttribute('checked'), '', 'failed removals stay selected for retry');
    assert.equal(await page.locator('[id="msfy-video-checkbox"][checked]').count(), 1);
    assert.equal(await page.evaluate(() => requests.filter(request => request.url.includes('/browse?')).length), 0, 'bulk tools do not reload the list');
    await page.evaluate(() => { history.pushState({}, '', '/playlist?list=other'); document.dispatchEvent(new Event('yt-navigate-finish')); });
    await page.waitForFunction(() => !document.querySelector('.msfy-liked-drag-handle'));
    await page.evaluate(() => send('destroy'));
    assert.deepEqual(errors, []);
    await context.close();
    console.log(`Liked Videos ${layout}: drag, keyboard, immediate moves, pagination, retry, failure, and cleanup passed.`);
  }
} finally { await browser.close(); }
