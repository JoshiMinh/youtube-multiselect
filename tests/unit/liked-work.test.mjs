import assert from 'node:assert/strict';
import test from 'node:test';
import { createLikedOrderQueue, removeLikedItems } from '../../src/polymer/liked-work.js';
import { stationaryLikedItems } from '../../src/polymer/liked-order.js';

const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
function fixture(initial, pause) {
  let visible = initial.slice(), server = initial.slice(), calls = [], latestState;
  const entered = deferred(), release = deferred();
  const queue = createLikedOrderQueue({
    initial, delay:1000, active:() => true,
    apply:order => { visible = order.slice(); },
    relike:async id => {
      calls.push(id);
      server = server.filter(value => value !== id);
      entered.resolve();
      if (pause) { pause = false; await release.promise; }
      server.unshift(id);
    },
    onState:state => { latestState = state; },
    onSaved:() => {}, onError:() => {},
  });
  return { queue, entered:entered.promise, release:release.resolve, get visible() { return visible; }, get server() { return server; }, get calls() { return calls; }, get state() { return latestState; } };
}

test('rapid edits coalesce before saving, including undo to the original order', async () => {
  const f = fixture(['a','b','c','d']);
  f.queue.submit(f.visible, ['d','a','b','c'], 'top');
  f.queue.submit(f.visible, ['b','d','a','c'], 'top');
  f.queue.submit(f.visible, ['a','b','c','d'], 'undo');
  await f.queue.flush();
  assert.deepEqual(f.calls, []);
  assert.deepEqual(f.server, f.visible);
  assert.equal(f.state.pending, false);
});

test('a newer order replaces the obsolete work after the current unlike/like pair', async () => {
  const f = fixture(['a','b','c','d','e'], true);
  f.queue.submit(f.visible, ['e','d','c','b','a'], 'reverse');
  const pending = f.queue.flush();
  await f.entered;
  f.queue.submit(f.visible, ['b','a','c','d','e'], 'new order');
  assert.deepEqual(f.visible, ['b','a','c','d','e']);
  f.release();
  await pending;
  assert.deepEqual(f.calls, ['b'], 'the other three obsolete pairs are never sent');
  assert.deepEqual(f.server, f.visible);
  assert.equal(f.state.pending, false);
});

test('cancellation finishes the in-flight pair and retains every liked video', async () => {
  const f = fixture(['a','b','c','d'], true);
  f.queue.submit(f.visible, ['d','c','b','a'], 'reverse');
  const pending = f.queue.flush();
  await f.entered;
  f.queue.cancel();
  assert.equal(f.queue.pending, true);
  f.release(); await pending;
  assert.deepEqual(f.calls, ['b']);
  assert.deepEqual(f.visible, f.server);
  assert.deepEqual([...f.server].sort(), ['a','b','c','d']);
  assert.equal(f.queue.pending, false);
});

test('newly loaded rows can be included while an order is still pending', async () => {
  const f = fixture(['a','b']);
  f.queue.submit(f.visible, ['b','a'], 'up');
  f.queue.submit([...f.visible, 'c'], ['c','b','a'], 'top');
  await f.queue.flush();
  assert.deepEqual(f.visible, ['c','b','a']);
  assert.deepEqual(f.server, ['c','b','a']);
});

test('failed saves restore the last confirmed order and discard pending work', async () => {
  let visible, errors = 0;
  const queue = createLikedOrderQueue({ initial:['a','b','c'], active:() => true, delay:1000,
    apply:order => { visible = order.slice(); }, relike:async () => { throw new Error('HTTP 500'); },
    onState:() => {}, onSaved:() => assert.fail('failure is not success'), onError:() => { errors++; } });
  queue.submit(['a','b','c'], ['c','a','b'], 'top');
  await queue.flush();
  assert.deepEqual(visible, ['a','b','c']);
  assert.equal(errors, 1);
  assert.equal(queue.pending, false);
});

test('moving one video in a 5,000-item list keeps all other rows stationary', () => {
  const current = Array.from({length:5000}, (_, index) => String(index));
  const order = [current.at(-1), ...current.slice(0,-1)];
  const stationary = stationaryLikedItems(current, order);
  assert.equal(stationary.size, 4999);
  assert.equal(stationary.has(current.at(-1)), false);
  assert.equal(stationaryLikedItems(current, current).size, 5000);
});

test('bulk removal uses bounded parallel requests and retains individual failures', async () => {
  let inFlight = 0, peak = 0;
  const release = deferred(), entered = deferred(), results = [];
  const task = removeLikedItems([0,1,2,3,4,5], async item => {
    inFlight++; peak = Math.max(peak, inFlight);
    if (peak === 4) entered.resolve();
    await release.promise;
    inFlight--;
    if (item === 2) throw new Error('HTTP 500');
  }, { active:() => true, onResult:(item,error) => results.push({item,error}) });
  await entered.promise;
  assert.equal(peak, 4);
  release.resolve(); await task;
  assert.equal(peak, 4);
  assert.equal(results.filter(result => !result.error).length, 5);
  assert.equal(results.find(result => result.error).item, 2);
});

test('bulk cancellation and rate limits stop dispatching new requests', async () => {
  for (const rateLimited of [false,true]) {
    const release = deferred(), entered = deferred();
    let active = true, calls = 0;
    const task = removeLikedItems(Array.from({length:100}, (_, index) => index), async () => {
      calls++; if (calls === 4) entered.resolve();
      await release.promise;
      if (rateLimited) throw new Error('HTTP 429');
    }, { active:() => active, onResult:() => {} });
    await entered.promise;
    if (!rateLimited) active = false;
    release.resolve(); await task;
    assert.equal(calls, 4);
  }
});
