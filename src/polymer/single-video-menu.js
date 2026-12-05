import { element as el, svg } from './dom.js';

const rows = [
  'ytd-playlist-video-renderer', 'ytd-video-renderer', 'ytd-grid-video-renderer',
  'ytd-rich-grid-media', 'ytd-compact-video-renderer', 'ytd-reel-item-renderer',
  'yt-lockup-view-model', 'ytm-shorts-lockup-view-model-v2', 'ytm-shorts-lockup-view-model',
].join(', ');

// YouTube reuses its popup between rows; capture the video at the menu trigger,
// never from the current selection or the most recently rendered popup data.
export function createSingleVideoMenu({ canLike, label, onLike, reorderActions = () => [] }) {
  let videoId, trigger, frame;
  const injected = [];
  const reset = () => {
    cancelAnimationFrame(frame);
    videoId = trigger = undefined;
    injected.splice(0).forEach(node => node.remove());
  };
  function capture(event) {
    if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
    const target = event.target;
    if (!(target instanceof Element) || injected.some(node => node.contains(target))) return;
    const row = target.closest(rows);
    reset();
    const control = target.closest('#menu, ytd-menu-renderer, button, yt-icon-button');
    if (!row || !control || !row.contains(control) || control.closest('[id^="msfy-"], .msfy-liked-drag-handle') || !canLike()) return;
    const data = row.data ?? row.__data?.data;
    const href = row.querySelector('a[href*="/watch?v="], a[href^="/shorts/"]')?.getAttribute('href');
    const id = data?.videoId ?? data?.videos?.[0]?.childVideoRenderer?.videoId ??
      (href?.match(/[?&]v=([\w-]{11})(?:[&#]|$)/) || href?.match(/^\/shorts\/([\w-]{11})(?:[/?#]|$)/))?.[1];
    if (!/^[\w-]{11}$/.test(id ?? '')) return;
    videoId = id;
    trigger = control;
    frame = requestAnimationFrame(refresh);
  }
  function refresh() {
    if (!canLike()) { reset(); return; }
    if (!videoId) return;
    const menu = [...document.querySelectorAll('ytd-popup-container ytd-menu-popup-renderer')]
      .find(node => node.getClientRects().length && !node.closest('[hidden], [aria-hidden="true"]'));
    const list = menu?.querySelector('tp-yt-paper-listbox, [role="menu"]');
    if (!list || injected[0]?.parentElement === list) return;
    injected.splice(0).forEach(node => node.remove());
    const id = videoId;
    const owner = trigger;
    function action(text, path, run, className = '') {
      const button = el('button', { type: 'button', class: `msfy-single-video-action ${className}`, role: 'menuitem' },
        svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.7, 'stroke-linejoin': 'round' },
          svg('path', { d: path })), el('span', {}, text));
      // Polymer's listbox selects on tap, before click. Keep it from closing and
      // removing our button before the request handler can run.
      button.addEventListener('tap', event => event.stopPropagation());
      button.addEventListener('keydown', event => {
        if (!['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) button.click();
      });
      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        if (!canLike()) return;
        // Close through YouTube's dropdown so its backdrop and focus state clear too.
        menu.closest('tp-yt-iron-dropdown')?.close?.();
        reset();
        owner?.focus();
        void run();
      });
      injected.push(button);
      return button;
    }
    list.prepend(action(label(), 'M7 10H3v11h4V10Zm0 0 5-7h1a2 2 0 0 1 2 2l-1 5h5a2 2 0 0 1 2 2l-2 7a3 3 0 0 1-3 2H7', () => onLike(id), 'msfy-single-video-like'));
    const moves = reorderActions(id);
    if (moves.length) {
      const separator = el('div', { class: 'msfy-single-video-separator', role: 'separator' });
      injected.push(separator);
      list.append(separator, ...moves.map(move => action(move.label, move.path, move.run)));
    }
    menu.closest('tp-yt-iron-dropdown')?.refit?.();
  }
  function navigate(event) {
    if (!injected.length || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const list = injected[0].parentElement;
    if (!list?.contains(event.target)) return;
    const items = [...list.querySelectorAll('[role="menuitem"]')].filter(node =>
      node.getClientRects().length && !node.hasAttribute('disabled') && node.getAttribute('aria-disabled') !== 'true');
    const current = event.target.closest('[role="menuitem"]');
    const index = items.indexOf(current);
    if (index < 0) return;
    const next = event.key === 'Home' ? items[0] : event.key === 'End' ? items.at(-1) :
      items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
    if (injected.includes(current) || injected.includes(next)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      next?.focus();
    }
  }
  document.addEventListener('click', capture, true);
  document.addEventListener('keydown', capture, true);
  document.addEventListener('keydown', navigate, true);
  document.addEventListener('yt-navigate-start', reset);
  document.addEventListener('yt-popup-closed', reset);
  return {
    refresh,
    destroy() {
      reset();
      document.removeEventListener('click', capture, true);
      document.removeEventListener('keydown', capture, true);
      document.removeEventListener('keydown', navigate, true);
      document.removeEventListener('yt-navigate-start', reset);
      document.removeEventListener('yt-popup-closed', reset);
    },
  };
}
