// Exercise collection-specific branches with mocked YouTube responses.
import assert from 'node:assert/strict';
import { launchBrowser, collectPageErrors, readBundle, readMessages, sessionCookie, installSessionConfig } from '../helpers/browser.mjs';
import { savedShortsDeletePath } from '../../src/polymer/saved-shorts-menu.js';

const polymer = await readBundle();
const messages = await readMessages('en', { flatten: true });
const browser = await launchBrowser();
try {
  for (const library of ['playlist', 'history', 'liked', 'saved-shorts', 'saved-shorts-native', 'music']) {
    const context = await browser.newContext();
    const music = library === 'music';
    const savedShorts = library.startsWith('saved-shorts');
    const native = library === 'saved-shorts-native';
    const list = library === 'liked' ? 'LL' : savedShorts ? 'YS' : 'fixture';
    const url = `https://${music ? 'music' : 'www'}.youtube.com/${library === 'history' ? 'feed/history' : `playlist?list=${list}`}`;
    const ids = ['aaaaaaaaaaa', music ? 'aaaaaaaaaaa' : 'bbbbbbbbbbb'];
    const tag = music ? 'ytmusic-responsive-list-item-renderer' : savedShorts ? 'ytm-shorts-lockup-view-model-v2' : 'ytd-playlist-video-renderer';
    const rows = ids.map((id, index) => {
      const content = `<a href="/${savedShorts ? `shorts/${id}` : `watch?v=${id}`}"><h3>Video ${index}</h3></a>${native ? '<div class="shortsLockupViewModelHostOutsideMetadataMenu"><button>More</button></div>' : ''}`;
      const card = `<${tag} data-index="${index}">${savedShorts ? `<ytm-shorts-lockup-view-model>${content}</ytm-shorts-lockup-view-model>` : content}</${tag}>`;
      return savedShorts ? `<ytd-rich-item-renderer>${card}</ytd-rich-item-renderer>` : card;
    }).join('');
    const html = `<html><head><meta charset="utf-8"><style>${tag} { display:block; position:relative; height:120px; width:240px; }</style></head><body>${music
      ? `<ytmusic-app><ytmusic-nav-bar><div id="right-content"></div></ytmusic-nav-bar><ytmusic-playlist-shelf-renderer>${rows}</ytmusic-playlist-shelf-renderer></ytmusic-app>`
      : `<ytd-app><div class="ytd-masthead" id="end"></div><ytd-browse class="ytd-page-manager" role="main" page-subtype="${library === 'history' ? 'history' : 'playlist'}"><div id="rows">${rows}</div></ytd-browse><ytd-popup-container></ytd-popup-container></ytd-app>`}</body></html>`;
    await context.addCookies([sessionCookie(music ? 'music.youtube.com' : 'www.youtube.com')]);
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    const errors = collectPageErrors(page);
    await page.route('**/*', (route) => route.fulfill({ body: html, contentType: 'text/html' }));
    await page.goto(url);
    await installSessionConfig(page);
    await page.evaluate(({ ids, list, tag, music, library }) => {
      const items = ids.map((id, index) => ({ playlistVideoRenderer: { videoId: id, setVideoId: `set-${index}` } }));
      const raw = {
        header: { playlistHeaderRenderer: { playlistId: list, isEditable: list === 'fixture' } },
        contents: { twoColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { richGridRenderer: {
          contents: ids.map((id, index) => ({ richItemRenderer: { content: { shortsLockupViewModel: { contentId: id, menu: { items: [
            { listItemViewModel: { onTap: { innertubeCommand: { feedbackEndpoint: { feedbackToken: `report-${index}` } } }, leadingImage: { iconType: 'FLAG' } } },
            { listItemViewModel: { onTap: { innertubeCommand: { feedbackEndpoint: { feedbackToken: `saved-${index}` } } }, leadingImage: { iconType: 'DELETE' } } },
          ] } } } } })),
        } } } }] } },
      };
      document.querySelector('ytd-browse') && (document.querySelector('ytd-browse').__data = { data: raw });
      document.querySelectorAll(tag).forEach((row, index) => {
        row.data = music ? {
          playlistItemData: { videoId: ids[index], playlistSetVideoId: `set-${index}` },
          flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: `Song ${index}` }] } } }, { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: index ? 'Beta' : 'Alpha' }] } } }],
        } : {
          videoId: ids[index], isPlayable: true, setVideoId: `set-${index}`, title: { simpleText: `Video ${index}` },
          menu: { menuRenderer: { items: [{ menuServiceItemRenderer: { serviceEndpoint: { feedbackEndpoint: { feedbackToken: `history-${index}` } } } }] } },
        };
      });
      if (music) document.querySelector('ytmusic-playlist-shelf-renderer').data = { contents: items, playlistId: list };
      if (library === 'playlist') {
        // YouTube can render continuation pages in separate containers and
        // expose edit IDs only in the playlist browse response.
        document.querySelectorAll(tag).forEach((row, index) => {
          delete row.data.setVideoId;
          row.data.publishDate = index ? '2021-01-01' : '2020-01-01';
          row.data.shortBylineText = { simpleText: index ? 'Beta' : 'Alpha' };
          const section = document.createElement('div');
          row.replaceWith(section);
          section.append(row);
        });
        const rows = document.querySelector('#rows');
        const list = document.createElement('ytd-playlist-video-list-renderer');
        list.append(...rows.children);
        rows.append(list);
        const suggestions = document.createElement('ytd-item-section-renderer');
        suggestions.innerHTML = '<h2>Suggestions</h2><ytd-playlist-video-renderer><a href="/watch?v=ccccccccccc">Suggested video</a></ytd-playlist-video-renderer>';
        rows.append(suggestions);
      }

      window.requests = [];
      window.toasts = [];
      const popup = document.querySelector('ytd-popup-container');
      if (popup) popup.handleOpenPopupAction = (event) => window.toasts.push(event.openPopupAction.popup.notificationActionRenderer.responseText.simpleText);
      window.fetch = async (url, init) => {
        window.requests.push({ url, body: JSON.parse(init.body) });
        return { ok: !window.failRequests, status: window.failRequests ? 500 : 200, json: async () => url.includes('/browse?') ? raw : {} };
      };
    }, { ids, list, tag, music, library });
    if (native) await page.evaluate(({ path }) => {
      const contents = document.querySelector('ytd-browse').__data.data.contents.twoColumnBrowseResultsRenderer.tabs[0].tabRenderer.content.richGridRenderer.contents;
      contents.forEach(item => { item.richItemRenderer.content.shortsLockupViewModel.menu = {}; });
      document.querySelectorAll('.shortsLockupViewModelHostOutsideMetadataMenu button').forEach(trigger => {
        trigger.onclick = () => {
          const menu = document.createElement('yt-list-view-model');
          menu.setAttribute('role', 'menu');
          menu.innerHTML = `<yt-list-item-view-model><svg><path d="report"></path></svg><button role="menuitem">Report</button></yt-list-item-view-model><yt-list-item-view-model><svg><path d="${path}"></path></svg><button role="menuitem">Localized removal</button></yt-list-item-view-model>`;
          menu.querySelector('button').onclick = () => { throw new Error('Wrong native menu action'); };
          menu.querySelectorAll('button')[1].onclick = () => {
            window.requests.push({ native: true });
            setTimeout(() => { trigger.closest('ytd-rich-item-renderer').remove(); menu.remove(); }, 30);
          };
          document.body.append(menu);
        };
      });
    }, { path: savedShortsDeletePath });
    await page.evaluate(polymer);
    await page.evaluate((messages) => {
      const send = (type, value) => window.dispatchEvent(new CustomEvent('msfy-outer-message', { detail: JSON.stringify({ type, value }) }));
      send('data', { messages });
      send('options-changed', { callout: 100, noRemovalConfirmation: true });
    }, messages);
    await page.locator('[id^="msfy-toggle-bar-button-"] > yt-icon-button').click();
    const boxes = page.locator('[id="msfy-video-checkbox"]');
    assert.equal(await boxes.count(), 2);
    if (library === 'playlist') {
      assert.equal(await page.locator('ytd-item-section-renderer [id="msfy-video-checkbox"]').count(), 0,
        'suggested videos are excluded from playlist selection');
    }
    if (savedShorts) {
      await page.locator('[id^="msfy-bar-"] #select').click();
      assert.equal(await page.locator('[id="msfy-video-checkbox"][checked]').count(), 2, 'select all includes each nested Short exactly once');
      await page.locator('[id^="msfy-bar-"] #unselect').click();
    }
    const action = async (id) => {
      await page.locator('[id^="msfy-bar-"] #menu').click();
      await page.locator(`#msfy-action-${id}`).click();
    };
    if (library === 'playlist') {
      await page.locator('[id^="msfy-bar-"] #select').click();
      await action('sort-date-desc');
      await page.waitForFunction(() => window.requests.some(r => r.body?.actions?.[0]?.action === 'ACTION_MOVE_VIDEO_AFTER'));
      const edit = await page.evaluate(() => window.requests.find(r => r.body?.actions?.[0]?.action === 'ACTION_MOVE_VIDEO_AFTER'));
      assert.deepEqual(edit.body.actions.map(a => a.setVideoId), ['set-0', 'set-1']);
      await page.locator('[id^="msfy-bar-"] #select').click();
      await action('group-by-channel');
      await page.waitForFunction(() => window.requests.filter(r => r.body?.actions?.[0]?.action === 'ACTION_MOVE_VIDEO_AFTER').length === 2);
      await page.locator('[id^="msfy-bar-"] #unselect').click();
      await page.evaluate(() => { window.requests = []; });
    }
    if (music) {
      await action('select-duplicates');
      assert.equal(await boxes.nth(1).getAttribute('checked'), '');
      await action('select-filter');
      await page.locator('#source-channel').check();
      await page.locator('#msfy-select-filter section > input').fill('Alpha');
      await page.locator('#msfy-select-filter #done').click();
      await page.waitForFunction(() => document.querySelector('#msfy-select-filter')?.dataset.state === 'success');
      assert.equal(await boxes.nth(0).getAttribute('checked'), '');
      await page.locator('#msfy-select-filter-close').click();
      console.log('Library checks passed: Music duplicate detection and artist filtering.');
    } else {
      await boxes.nth(1).locator('..').click();
      if (library === 'liked') {
        await action('move-to-top');
        await page.waitForFunction(() => window.requests.some((r) => r.url.includes('/like/like')));
        assert.equal(await page.evaluate(() => window.requests[0].url.includes('/like/removelike')), true);
      } else {
        if (savedShorts && !native) {
          await page.evaluate(() => { window.failRequests = true; });
          await action('remove-videos');
          await page.waitForFunction(() => window.toasts.some(text => text.includes('HTTP 500')));
          assert.equal(await boxes.count(), 2, 'failed Saved Shorts removal retains rows');
          assert.equal(await boxes.nth(1).getAttribute('checked'), '', 'failed removal retains the selection for retry');
          await page.evaluate(() => { window.failRequests = false; });
        }
        await action('remove-videos');
        await page.waitForFunction(() => document.querySelectorAll('[id="msfy-video-checkbox"]').length === 1);
        const request = await page.evaluate(() => window.requests[0]);
        if (library === 'history') assert.deepEqual(request.body.feedbackTokens, ['history-1']);
        if (savedShorts && !native) assert.deepEqual(request.body.feedbackTokens, ['saved-1']);
        if (native) assert.equal(request.native, true, 'invokes YouTube native removal when tokens are absent');
        if (savedShorts) {
          assert.equal(await page.locator('ytd-rich-item-renderer').count(), 1, 'removes the entire Shorts card');
          assert.equal(await page.evaluate(() => document.querySelector('ytd-browse').__data.data.contents.twoColumnBrowseResultsRenderer.tabs[0].tabRenderer.content.richGridRenderer.contents.length), 1, 'removes stale playlist data');
        }
        if (library === 'playlist') assert.equal(request.body.actions[0].setVideoId, 'set-1');
        assert.equal(await page.locator('html').count(), 1, 'removing from a one-item list retains the document');
        await boxes.first().locator('..').click();
        await action('remove-videos');
        await page.waitForFunction(() => document.querySelectorAll('[id="msfy-video-checkbox"]').length === 0);
        assert.equal(await page.locator('html').count(), 1, 'removing the final item retains the document');
      }
      console.log(`Library checks passed: ${library} ${library === 'liked' ? 're-like ordering' : 'removal'}.`);
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
}
