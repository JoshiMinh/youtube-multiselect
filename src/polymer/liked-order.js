// The shortest prefix that must be re-liked to produce the requested order.
// Everything left over retains its relative order and original like time.
export function relikePrefix(current, order) {
  const positions = new Map(current.map((id, index) => [id, index]));
  if (positions.size !== current.length || order.length !== current.length ||
      new Set(order).size !== order.length || order.some(id => !positions.has(id))) {
    throw new Error('Invalid Liked Videos order');
  }
  let end = order.length, previous = current.length;
  while (end > 0 && positions.get(order[end - 1]) < previous) {
    previous = positions.get(order[--end]);
  }
  return order.slice(0, end);
}

export function moveLikedItems(current, selected, anchor, after = false) {
  const moving = current.filter(id => selected.has(id));
  if (selected.has(anchor)) return current.slice();
  const remaining = current.filter(id => !selected.has(id));
  const index = anchor == null ? (after ? remaining.length : 0) : remaining.indexOf(anchor);
  if (index < 0) return current.slice();
  remaining.splice(index + (anchor != null && after ? 1 : 0), 0, ...moving);
  return remaining;
}

// Keep the longest subsequence already in the right order mounted in place.
// Moving a small selection through a large list then only moves that selection.
export function stationaryLikedItems(current, order) {
  const positions = new Map(current.map((id, index) => [id, index]));
  const tails = [], indexes = [], previous = new Int32Array(order.length).fill(-1);
  order.forEach((id, index) => {
    const value = positions.get(id);
    let low = 0, high = tails.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (tails[middle] < value) low = middle + 1;
      else high = middle;
    }
    if (low) previous[index] = indexes[low - 1];
    tails[low] = value;
    indexes[low] = index;
  });
  const stationary = new Set();
  for (let index = indexes.at(-1); index != null && index >= 0; index = previous[index]) stationary.add(order[index]);
  return stationary;
}
