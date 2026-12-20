import assert from 'node:assert/strict';
import test from 'node:test';
import { relikePrefix, moveLikedItems } from '../../src/polymer/liked-order.js';

test('Liked Videos reorder re-likes the smallest possible prefix', () => {
  const current = ['a', 'b', 'c', 'd', 'e'];
  const permutations = items => items.length ? items.flatMap((id, index) => permutations(items.filter((_, i) => i !== index)).map(tail => [id, ...tail])) : [[]];
  for (const desired of permutations(current)) {
    const prefix = relikePrefix(current, desired);
    const simulate = prefix => [...prefix, ...current.filter(id => !prefix.includes(id))];
    assert.deepEqual(simulate(prefix), desired);
    if (prefix.length) assert.notDeepEqual(simulate(prefix.slice(0, -1)), desired, 'one fewer re-like cannot produce this order');
  }
  assert.deepEqual(relikePrefix(current, ['e', 'a', 'b', 'c', 'd']), ['e']);
  assert.deepEqual(relikePrefix(current, current), []);
});

test('Liked Videos moves retain selected and unselected relative order', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(moveLikedItems(ids, new Set(['b', 'd']), 'e', true), ['a', 'c', 'e', 'b', 'd']);
  assert.deepEqual(moveLikedItems(ids, new Set(['b', 'd']), 'a'), ['b', 'd', 'a', 'c', 'e']);
  assert.deepEqual(moveLikedItems(ids, new Set(['b', 'd']), null, true), ['a', 'c', 'e', 'b', 'd']);
  assert.deepEqual(moveLikedItems(ids, new Set(['b', 'd']), 'b'), ids);
});

test('Invalid liked orders are rejected before sending requests', () => {
  for (const order of [['a'], ['a', 'a'], ['a', 'c']]) assert.throws(() => relikePrefix(['a', 'b'], order));
  assert.throws(() => relikePrefix(['a', 'a'], ['a', 'a']));
});
