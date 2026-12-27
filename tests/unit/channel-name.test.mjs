import test from 'node:test';
import assert from 'node:assert/strict';
import { channelName } from '../../src/polymer/channel-name.js';

test('channel names exclude view counts and ages on modern and legacy cards', () => {
  const modern = { metadata: { lockupMetadataViewModel: { metadata: { contentMetadataViewModel: {
    metadataRows: [{ metadataParts: [{ text: { content: 'Alpha' } }, { text: { content: '2M views' } }] }],
  } } } } };
  assert.equal(channelName(modern), 'Alpha');
  assert.equal(channelName({ shortBylineText: { runs: [{ text: 'Alpha' }] } }), 'Alpha');
  assert.equal(channelName({}, { querySelector: selector => selector === 'yt-content-metadata-view-model' ? { textContent: 'Alpha · 2M views · 5y ago' } : null }), 'Alpha');
  assert.equal(channelName({}, { querySelector: () => null }), '');
});
