import assert from 'node:assert/strict';
import test from 'node:test';
import { createCollectionRemoval } from '../../src/polymer/collection-removal.js';

function fixture(pathname) {
  const state = { location: { href: `https://www.youtube.com${pathname}` }, requests: [], removed: [], notices: [], refreshes: 0 };
  let resolve;
  const pending = new Promise(done => { resolve = done; });
  const checkboxes = [0, 1].map(index => {
    const row = { matches: () => false, remove: () => state.removed.push(index) };
    return { index, parentElement: { parentElement: row } };
  });
  const view = {
    selection: () => checkboxes,
    playlistId: () => 'fixture',
    isPlaylist: () => new URL(state.location.href).pathname === '/playlist',
    isHistory: () => new URL(state.location.href).pathname === '/feed/history',
    rowFromCheckbox: checkbox => ({ data: { menu: { menuRenderer: { items: [{
      menuServiceItemRenderer: { serviceEndpoint: { feedbackEndpoint: { feedbackToken: `history-${checkbox.index}` } } },
    }] } } } }),
  };
  const removals = createCollectionRemoval({
    window: state, view, isDestroyed: () => false, getMessages: () => ({ removeVideos: 'Remove', invalidData: 'Invalid data' }),
    serviceRequest: async endpoint => { state.requests.push(endpoint); await pending; },
    recordRemoved: count => { state.count = count; }, notify: text => state.notices.push(text),
    refresh: () => { state.refreshes++; },
  });
  return { state, removals, resolve };
}

test('History removal stops pending work after navigation', async () => {
  const { state, removals, resolve } = fixture('/feed/history');
  const work = removals.removeHistory(false);
  assert.equal(state.requests.length, 1);
  state.location.href = 'https://www.youtube.com/playlist?list=other';
  resolve();
  await work;
  assert.equal(state.requests.length, 1, 'does not send another removal on the new page');
  assert.deepEqual(state.removed, [], 'does not mutate the old view after navigation');
  assert.deepEqual(state.notices, []);
});

test('History removal ignores repeated clicks while a request is pending', async () => {
  const { state, removals, resolve } = fixture('/feed/history');
  const first = removals.removeHistory(false);
  const second = removals.removeHistory(false);
  assert.equal(state.requests.length, 1);
  resolve();
  await Promise.all([first, second]);
  assert.equal(state.requests.length, 2);
  assert.deepEqual(state.removed, [0, 1]);
});

test('playlist completion cannot navigate back from a watch page with the same list ID', () => {
  const { state, removals } = fixture('/playlist?list=fixture');
  const complete = removals.capturePlaylistRows();
  state.location.href = 'https://www.youtube.com/watch?v=aaaaaaaaaaa&list=fixture';
  complete(true);
  assert.equal(state.refreshes, 0);
  assert.deepEqual(state.removed, []);
  assert.deepEqual(state.notices, []);
});
