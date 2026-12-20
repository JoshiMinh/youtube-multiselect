import assert from 'node:assert/strict';
import test from 'node:test';
import { removeSavedShortViaMenu, savedShortsDeletePath } from '../../src/polymer/saved-shorts-menu.js';

function fixture({ remove = true, icon = savedShortsDeletePath } = {}) {
  let opened = false, clicks = 0, disconnected = 0;
  const row = { isConnected: true };
  const action = { click() { clicks++; if (remove) row.isConnected = false; } };
  const item = {
    querySelectorAll: () => [{ getAttribute: () => icon }],
    querySelector: () => action,
  };
  const menu = { getClientRects: () => [1], querySelectorAll: () => [item] };
  const document = {
    body: {},
    defaultView: {
      setTimeout, clearTimeout,
      MutationObserver: class { observe() {} disconnect() { disconnected++; } },
    },
    querySelectorAll: () => opened ? [menu] : [],
  };
  row.ownerDocument = document;
  row.querySelector = () => ({ click() { opened = true; } });
  return { row, clicks: () => clicks, disconnected: () => disconnected };
}

test('native Saved Shorts removal requires YouTube to remove the row', async () => {
  const success = fixture();
  await removeSavedShortViaMenu(success.row, () => true, 20);
  assert.equal(success.clicks(), 1);
  assert.equal(success.disconnected(), 2, 'both observers are cleaned up');
  const failure = fixture({ remove: false });
  await assert.rejects(removeSavedShortViaMenu(failure.row, () => true, 20), /did not confirm/);
  assert.equal(failure.row.isConnected, true, 'failed removal never hides the card');
  assert.equal(failure.disconnected(), 2);
});

test('native removal never clicks an unknown icon or an inactive page', async () => {
  const unknown = fixture({ icon: 'report' });
  await assert.rejects(removeSavedShortViaMenu(unknown.row, () => true, 20), /did not confirm/);
  assert.equal(unknown.clicks(), 0);
  const inactive = fixture();
  await assert.rejects(removeSavedShortViaMenu(inactive.row, () => false, 20), /unavailable/);
  assert.equal(inactive.clicks(), 0);
});
