import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesDuration, parseDurationInput, parseViews, sortedVideos, videoDuration, videoViews } from '../../src/polymer/sort-videos.js';

test('view counts sort in both directions with missing values last', () => {
  assert.equal(parseViews('1,234,567 views'), 1234567);
  assert.equal(parseViews('1.2M views'), 1200000);
  assert.equal(parseViews('2,5 K Aufrufe'), 2500);
  assert.equal(parseViews('No views'), 0);
  assert.equal(parseViews('3日 前'), 3);
  assert.equal(videoViews({}, { querySelectorAll: () => [{ textContent: '42 views' }] }), 42);
  assert.equal(videoViews({}), null);
  const items = [{id:'a',data:{viewCount:'2000'}},{id:'b',data:{viewCountText:{simpleText:'12 views'}}},{id:'c',data:{}},{id:'d',data:{shortViewCountText:{runs:[{text:'2K views'}]}}}];
  assert.deepEqual(sortedVideos(items, 'views', 'asc'), { order:['b','a','d','c'], known:3 });
  assert.deepEqual(sortedVideos(items, 'views', 'desc').order, ['a','d','b','c']);
});

test('duration thresholds accept mm:ss and hh:mm:ss and compare strictly', () => {
  assert.equal(parseDurationInput('5:00'), 300);
  assert.equal(parseDurationInput('1:05:00'), 3900);
  assert.equal(parseDurationInput('5:60'), null);
  assert.equal(parseDurationInput('1:60:00'), null);
  assert.equal(matchesDuration(299, 300, false), true);
  assert.equal(matchesDuration(301, 300, false), false);
  assert.equal(matchesDuration(301, 300, true), true);
  assert.equal(matchesDuration(300, 300, true), false);
  assert.equal(matchesDuration(null, 300, false), false);
});

test('duration matching reuses playlist metadata and DOM duration fallback', () => {
  assert.equal(videoDuration({ lengthSeconds: '75' }), 75);
  assert.equal(videoDuration({}, { querySelectorAll: () => [{ textContent: '1:15' }] }), 75);
  assert.equal(videoDuration({}, { querySelectorAll: () => [{ textContent: 'LIVE' }] }), null);
});

test('duration sorts stably in both directions with unknown and live items last', () => {
  const items = [{id:'a',data:{lengthSeconds:'90'}},{id:'b',data:{lengthText:{simpleText:'1:00'}}},{id:'c',data:{lengthText:{simpleText:'LIVE'}}},{id:'d',data:{lengthSeconds:90}}];
  assert.deepEqual(sortedVideos(items,'duration','asc').order, ['b','a','d','c']);
  assert.deepEqual(sortedVideos(items,'duration','desc').order, ['a','d','b','c']);
});

test('date sorts ISO and relative metadata while leaving unknown dates last', () => {
  const now = Date.parse('2026-11-16');
  const items = [{id:'a',data:{publishDate:'2026-01-01'}},{id:'b',data:{publishedTimeText:{simpleText:'2 days ago'}}},{id:'c',data:{}},{id:'d',data:{publishedTimeText:{simpleText:'1年前'}}}];
  assert.deepEqual(sortedVideos(items,'date','asc',now).order,['d','a','b','c']);
  assert.deepEqual(sortedVideos(items,'date','desc',now).order,['b','a','d','c']);
  assert.equal(sortedVideos([{id:'a',data:{}}],'date','asc').known,0);
});

test('date sorting understands localized YouTube metadata and falls back to the row', () => {
  const now = Date.parse('2026-11-16');
  const items = [
    {id:'fr', data:{publishedTimeText:{simpleText:'il y a 3 mois'}}},
    {id:'es', data:{videoInfo:{runs:[{text:'120 visualizaciones · hace 2 días'}]}}},
    {id:'de', data:{publishedTimeText:{simpleText:'unknown'}}, row:{querySelector:()=>null, querySelectorAll:()=>[{textContent:'Kanal · vor 1 Jahr'}]}},
    {id:'ja', data:{publishedTimeText:{simpleText:'1 カ月前'}}},
    {id:'unknown', data:{}},
  ];
  assert.deepEqual(sortedVideos(items,'date','asc',now).order, ['de','fr','ja','es','unknown']);
  assert.deepEqual(sortedVideos(items,'date','desc',now).order, ['es','ja','fr','de','unknown']);
});

test('date sorting handles compact playlist ages shown by YouTube', () => {
  const items = ['6y ago', '4y ago', '11mo ago', '2d ago', '1w ago'].map((age, id) => ({
    id, row: { querySelector: () => null, querySelectorAll: () => [{ textContent: `BLACKPINK · 176M · ${age}` }] },
  }));
  assert.deepEqual(sortedVideos(items, 'date', 'asc').order, [0, 1, 2, 4, 3]);
  assert.deepEqual(sortedVideos(items, 'date', 'desc').order, [3, 4, 2, 1, 0]);
  assert.equal(sortedVideos(items, 'date', 'asc').known, 5);
});


test('reads updated badge renderer and playlist metadata DOM without raw data', () => {
  const row = (duration, date) => ({
    querySelector: () => null,
    querySelectorAll: (selector) => selector.includes('yt-thumbnail-overlay-badge-view-model')
      ? [{textContent:duration}] : selector.includes('#video-info') ? [{textContent:date}] : [],
  });
  const items = [
    {id:'a',row:row('2:27','Lessons in Meme Culture · 37万 回視聴 · 7 か月前')},
    {id:'b',row:row('2:16','Kotte Animation · 727万 回視聴 · 2 年前')},
    {id:'c',row:row('9:25','Shark Tank Global · 1383万 回視聴 · 1 か月前')},
  ];
  assert.deepEqual(sortedVideos(items,'duration','asc').order,['b','a','c']);
  assert.deepEqual(sortedVideos(items,'date','asc').order,['b','a','c']);
  assert.deepEqual(sortedVideos(items,'date','desc').order,['c','a','b']);
});
