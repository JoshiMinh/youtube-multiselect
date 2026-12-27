import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlaylistView } from '../../src/polymer/playlist-view.js';

test('playlist selection excludes suggested videos even when they use playlist renderers', () => {
  const video = { closest: () => null, getClientRects: () => [1] };
  const suggestion = { closest: () => null, getClientRects: () => [1] };
  const boxes = [video, suggestion].map(row => ({ parentElement: { parentElement: row } }));
  const list = { contains: row => row === video };
  const document = {
    querySelector: () => list,
    querySelectorAll: () => boxes,
  };
  const view = createPlaylistView({ window: { location: { pathname: '/playlist' } }, document,
    isMusic: false, pageSelector: 'ytd-browse', checkboxSelector: '.box', selectedSelector: '.checked' });
  assert.deepEqual(view.checkboxes(), [boxes[0]]);
  assert.deepEqual(view.selection(), [boxes[0]]);
  assert.equal(view.isPlaylistItem(suggestion), false);
});
