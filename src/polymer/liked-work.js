import { relikePrefix } from './liked-order.js';

// Reorders remain serial: finishing an unlike/like pair is mandatory before
// switching plans. New edits replace the pending plan instead of adding jobs.
export function createLikedOrderQueue({ initial, relike, apply, active, onState, onSaved, onError, delay = 120 }) {
  let confirmed = initial.slice(), desired, message, timer, running, version = 0;
  let cancelled = false, recovering = false, done = 0, total = 0;
  const state = () => onState({ pending:Boolean(timer || running), done, total });
  const restore = () => { if (active()) apply(confirmed); };
  async function drain() {
    try {
      while (active() && desired && !cancelled) {
        const prefix = relikePrefix(confirmed, desired), revision = version;
        total = done + prefix.length;
        state();
        if (!prefix.length) break;
        for (const id of prefix.reverse()) {
          if (!active() || cancelled) break;
          await relike(id);
          confirmed = [id, ...confirmed.filter(candidate => candidate !== id)];
          done++;
          state();
          if (revision !== version) break;
        }
      }
      if (cancelled) restore();
      else if (active() && desired) onSaved(message, done);
    } catch (error) {
      recovering = true;
      desired = undefined;
      try { restore(); } catch { error.needsRefresh = true; }
      if (active()) await onError(error);
    } finally {
      desired = undefined;
      running = undefined;
      recovering = false;
      done = total = 0;
      state();
    }
  }
  function start() {
    clearTimeout(timer);
    timer = undefined;
    if (!running && desired && active()) {
      // Set the promise before drain emits state or calls user code.
      running = Promise.resolve().then(drain);
      state();
    } else if (!running && !active()) {
      desired = undefined;
      state();
    }
    return running;
  }
  return {
    submit(current, order, label) {
      if (recovering) throw new Error('Liked Videos is recovering from a failed request');
      relikePrefix(current, order); // Validate before changing visible state.
      const known = new Set(confirmed);
      const currentSet = new Set(current);
      if (confirmed.some(id => !currentSet.has(id))) throw new Error('Liked Videos changed while saving');
      const nextConfirmed = [...confirmed, ...current.filter(id => !known.has(id))];
      relikePrefix(nextConfirmed, order);
      confirmed = nextConfirmed;
      desired = order.slice();
      message = label;
      cancelled = false;
      version++;
      apply(order);
      if (!running) {
        clearTimeout(timer);
        timer = setTimeout(start, delay);
        total = relikePrefix(confirmed, desired).length;
      }
      state();
    },
    async flush() { await start(); },
    cancel() {
      clearTimeout(timer);
      timer = undefined;
      cancelled = true;
      desired = undefined;
      if (!running) { restore(); done = total = 0; state(); }
    },
    get pending() { return Boolean(timer || running); },
  };
}

// Unlike requests are independent; limit concurrency and stop dispatching after
// cancellation, authentication errors or rate limiting. In-flight results settle.
export async function removeLikedItems(items, remove, { active, onResult, concurrency = 4 }) {
  let next = 0, halted = false;
  async function worker() {
    while (!halted && active() && next < items.length) {
      const item = items[next++];
      let failure = null;
      try {
        await remove(item);
      } catch (error) {
        failure = error;
        if (/HTTP (?:401|429)\b/.test(error?.message ?? '')) halted = true;
      }
      onResult(item, failure);
    }
  }
  await Promise.all(Array.from({ length:Math.min(concurrency, items.length) }, worker));
}
