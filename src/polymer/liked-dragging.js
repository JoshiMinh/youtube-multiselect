import { element, svg } from './dom.js';
import { stepMove } from './playlist.js';
import { moveLikedItems } from './liked-order.js';

export function createLikedDragging({ canReorder, busy, entries, label, onReorder, onFinish = () => {} }) {
  const handles = new Map();
  let dragging, destination, frame, preview, suppressClick = false;
  function clearDestination() {
    destination?.row.removeAttribute('data-msfy-drop');
    destination = undefined;
  }
  function reset() {
    const previous = dragging;
    dragging = undefined;
    cancelAnimationFrame(frame);
    frame = undefined;
    clearDestination();
    preview?.remove();
    preview = undefined;
    if (!previous) return;
    for (const entry of previous.current) if (previous.selected.has(entry.id)) entry.row.removeAttribute('data-msfy-dragging');
    if (previous.handle.hasPointerCapture(previous.pointerId)) previous.handle.releasePointerCapture(previous.pointerId);
    document.documentElement.removeAttribute('data-msfy-drag-active');
    onFinish();
  }
  const handleOf = event => event.target instanceof Element && event.target.closest('.msfy-liked-drag-handle');
  function start(event) {
    const handle = handleOf(event);
    if (!handle || event.button !== 0 || !canReorder() || busy() || dragging) return;
    const current = entries();
    const entry = current.find(entry => handles.get(entry.row) === handle);
    if (!entry) return;
    const selected = new Set(current.filter(item => entry.selected ? item.selected : item.id === entry.id).map(item => item.id));
    // Snapshot rows once. Pointer movement never queries every checkbox or row.
    const bounds = current.map(item => {
      const rect = item.row.getBoundingClientRect();
      return { entry:item, top:rect.top + scrollY, bottom:rect.bottom + scrollY, left:rect.left, right:rect.right };
    });
    dragging = { current, selected, bounds, byRow:new Map(current.map(item => [item.row, item])),
      handle, pointerId:event.pointerId, page:location.href, originX:event.clientX, originY:event.clientY,
      x:event.clientX, y:event.clientY, started:false, entry };
    event.preventDefault();
    event.stopImmediatePropagation();
    handle.focus({ preventScroll:true });
    handle.setPointerCapture(event.pointerId);
  }
  function showPreview() {
    const source = dragging.entry.row;
    const image = source.querySelector('yt-thumbnail-view-model img, ytd-thumbnail img, img');
    const title = source.querySelector('h3, #video-title, a[href*="/watch?v="]')?.textContent?.trim() || label();
    preview = element('div', { class:'msfy-liked-drag-preview', 'aria-hidden':'true' },
      image ? element('img', { src:image.currentSrc || image.src, alt:'' }) : null,
      element('span', {}, title));
    document.body.append(preview);
    document.documentElement.setAttribute('data-msfy-drag-active', '');
    for (const entry of dragging.current) if (dragging.selected.has(entry.id)) entry.row.setAttribute('data-msfy-dragging', '');
  }
  function render() {
    frame = undefined;
    if (!dragging?.started) return;
    const { x, y } = dragging;
    const speed = y < 56 ? -Math.ceil((56 - y) / 4) : y > innerHeight - 56 ? Math.ceil((y - innerHeight + 56) / 4) : 0;
    const beforeScroll = scrollY;
    if (speed) window.scrollBy(0, Math.max(-18, Math.min(18, speed)));
    preview.style.transform = `translate3d(${Math.max(8, Math.min(x + 16, innerWidth - 288))}px, ${Math.max(8, Math.min(y + 12, innerHeight - 76))}px, 0)`;
    const hit = document.elementFromPoint(x, y);
    let entry = dragging.byRow.get(hit?.closest('[data-msfy-liked-row]'));
    // The space between two rows is also a drop target. Search cached bounds.
    if (!entry && hit && dragging.current[0]?.row.parentElement?.parentElement?.contains(hit)) {
      const bounds = dragging.bounds;
      let low = 0, high = bounds.length - 1;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (bounds[mid].bottom < y + scrollY) low = mid + 1;
        else high = mid;
      }
      const candidate = bounds[low];
      if (candidate && x >= candidate.left - 36 && x <= candidate.right) entry = candidate.entry;
    }
    if (!entry || dragging.selected.has(entry.id)) clearDestination();
    else {
      const rect = entry.row.getBoundingClientRect();
      const after = y >= rect.top + rect.height / 2;
      if (destination?.id !== entry.id || destination.after !== after) {
        clearDestination();
        destination = { ...entry, after };
        entry.row.setAttribute('data-msfy-drop', after ? 'after' : 'before');
      }
    }
    if (speed && scrollY !== beforeScroll) frame = requestAnimationFrame(render);
  }
  function move(event) {
    if (!dragging || event.pointerId !== dragging.pointerId) return;
    if (!canReorder() || busy() || dragging.page !== location.href) { reset(); return; }
    dragging.x = event.clientX;
    dragging.y = event.clientY;
    if (!dragging.started) {
      if (Math.hypot(event.clientX - dragging.originX, event.clientY - dragging.originY) < 5) return;
      dragging.started = true;
      showPreview();
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!frame) frame = requestAnimationFrame(render);
  }
  function finish(event) {
    if (!dragging || event.pointerId !== dragging.pointerId) return;
    const previous = dragging;
    let order;
    if (previous.started) {
      event.preventDefault();
      event.stopImmediatePropagation();
      previous.x = event.clientX;
      previous.y = event.clientY;
      cancelAnimationFrame(frame);
      render();
      if (destination && canReorder() && !busy() && previous.page === location.href) {
        order = moveLikedItems(previous.current.map(entry => entry.id), previous.selected, destination.id, destination.after);
      }
      suppressClick = true;
      setTimeout(() => { suppressClick = false; }, 0);
    }
    reset();
    if (order) onReorder(order);
  }
  function cancel(event) {
    if (dragging && (event.type === 'yt-navigate-start' || event.pointerId === dragging.pointerId)) reset();
  }
  function click(event) {
    if (!suppressClick && !handleOf(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  function nativeDrag(event) { if (handleOf(event)) event.preventDefault(); }
  function key(event) {
    if (dragging && event.key === 'Escape') {
      event.preventDefault(); event.stopImmediatePropagation(); reset(); return;
    }
    const handle = handleOf(event);
    if (!handle || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!canReorder() || busy()) return;
    const current = entries(), entry = current.find(entry => handles.get(entry.row) === handle);
    if (!entry) return;
    const ids = current.map(entry => entry.id), selected = new Set([entry.id]);
    const order = event.key === 'Home' || event.key === 'End'
      ? moveLikedItems(ids, selected, null, event.key === 'End')
      : stepMove(ids, selected, event.key === 'ArrowUp' ? 'up' : 'down').order;
    onReorder(order);
  }
  function remove(row, handle) {
    handle.remove();
    row.removeAttribute('data-msfy-liked-row');
    row.removeAttribute('data-msfy-drop');
    row.removeAttribute('data-msfy-dragging');
    row.classList.remove('msfy-liked-gutter');
    handles.delete(row);
  }
  function update() {
    if (dragging) return;
    const current = canReorder() ? entries() : [];
    const active = new Set(current.map(entry => entry.row));
    for (const [row, handle] of handles) if (!active.has(row)) remove(row, handle);
    const text = current.length ? label() : '';
    for (const { row } of current) {
      let handle = handles.get(row);
      if (!handle) {
        handle = element('button', { type:'button', class:'msfy-liked-drag-handle', draggable:'false' },
          svg('svg', { viewBox:'0 0 24 24', 'aria-hidden':'true', fill:'currentColor' },
            [6, 12, 18].flatMap(cy => [9, 15].map(cx => svg('circle', { cx, cy, r:1.5 })))));
        handles.set(row, handle);
        row.setAttribute('data-msfy-liked-row', '');
        row.classList.toggle('msfy-liked-gutter', !row.querySelector('#index-container'));
        row.append(handle);
      }
      if (handle.disabled !== busy()) handle.disabled = busy();
      if (handle.getAttribute('aria-label') !== text) handle.setAttribute('aria-label', text);
      if (handle.title !== text) handle.title = text;
    }
  }
  document.addEventListener('pointerdown', start, true);
  document.addEventListener('pointermove', move, { capture:true, passive:false });
  document.addEventListener('pointerup', finish, true);
  document.addEventListener('pointercancel', cancel, true);
  document.addEventListener('lostpointercapture', cancel, true);
  document.addEventListener('click', click, true);
  document.addEventListener('dragstart', nativeDrag, true);
  window.addEventListener('keydown', key, true);
  document.addEventListener('yt-navigate-start', cancel);
  return {
    update,
    get active() { return Boolean(dragging); },
    destroy() {
      reset();
      for (const [row, handle] of handles) remove(row, handle);
      document.removeEventListener('pointerdown', start, true);
      document.removeEventListener('pointermove', move, true);
      document.removeEventListener('pointerup', finish, true);
      document.removeEventListener('pointercancel', cancel, true);
      document.removeEventListener('lostpointercapture', cancel, true);
      document.removeEventListener('click', click, true);
      document.removeEventListener('dragstart', nativeDrag, true);
      window.removeEventListener('keydown', key, true);
      document.removeEventListener('yt-navigate-start', cancel);
    },
  };
}
