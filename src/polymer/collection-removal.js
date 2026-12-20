import { savedShortsRemovalToken } from './playlist.js';
import { rowContainer } from './playlist-view.js';
import { removeLikedItems } from './liked-work.js';
import { removeSavedShortViaMenu } from './saved-shorts-menu.js';

// Shared state is explicit because Liked Videos reordering and removal must coordinate.
export function createCollectionRemoval({
  window, view, likedState, likedEntries, isDestroyed, getMessages,
  request, serviceRequest, recordRemoved, cutSelection, selectionChanged,
  notify, refresh, progress, onLikedChanged, onLikedFinished,
}) {
  let shortsRemoving = false, historyRemoving = false;
  const selectedRows = () => view.selection().map(checkbox => ({
    checkbox, row: rowContainer(checkbox.parentElement.parentElement),
  }));
  const notifyRemoved = count => notify(`✔️   ${getMessages().removeVideos} (${count})`);

  function capturePlaylistRows() {
    const playlistId = view.playlistId();
    const page = window.location.href;
    const rows = selectedRows().map(entry => entry.row);
    return success => {
      if (!success || isDestroyed() || window.location.href !== page || !view.isPlaylist() || view.playlistId() !== playlistId) return;
      rows.forEach(row => row.remove());
      notifyRemoved(rows.length);
      refresh();
    };
  }

  async function removeHistory(cut) {
    if (historyRemoving) return;
    const entries = selectedRows().map(({ checkbox, row }) => ({ row, data: view.rowFromCheckbox(checkbox).data }));
    const page = window.location.href;
    const active = () => !isDestroyed() && view.isHistory() && window.location.href === page;
    if (cut) cutSelection(view.selectedVideoIds());
    historyRemoving = true;
    let removed = 0;
    try {
      for (const { row, data } of entries) {
        if (!active()) break;
        try {
          const menu = data?.menu?.menuRenderer;
          const endpoint = menu?.topLevelButtons?.map(item => item.buttonRenderer?.serviceEndpoint?.feedbackEndpoint).find(Boolean) ||
            menu?.items?.map(item => item.menuServiceItemRenderer?.serviceEndpoint?.feedbackEndpoint).find(Boolean);
          if (!endpoint) throw new Error(getMessages().invalidData);
          await serviceRequest({ feedbackEndpoint: endpoint });
          if (!active()) break;
          row.remove();
          removed++;
        } catch (error) {
          if (active()) notify('👎   ' + (error?.message || getMessages().invalidData));
          break;
        }
      }
    } finally {
      historyRemoving = false;
      recordRemoved(removed);
    }
    if (removed && active()) notifyRemoved(removed);
  }

  // Unlike operations retain bounded concurrency, cancellation, and reorder coordination.
  async function removeLiked() {
    if (likedState.removing) return;
    let entries = likedEntries().filter(entry => entry.selected);
    const requested = new Set(entries.map(entry => entry.id));
    const page = window.location.href, generation = likedState.generation;
    if (!entries.length) return;
    likedState.removing = true;
    likedState.cancelRemoval = false;
    const active = () => !isDestroyed() && view.isLiked() && generation === likedState.generation && window.location.href === page;
    const pending = [];
    let removed = 0, done = 0, frame;
    function flush() {
      frame = undefined;
      const completed = pending.splice(0);
      if (!active()) return;
      const ids = new Set(completed.map(entry => entry.id));
      for (const entry of completed) entry.container.remove();
      const items = view.contents();
      if (ids.size && Array.isArray(items)) {
        for (let index = items.length - 1; index >= 0; index--) {
          const id = JSON.stringify(items[index]).match(/"(?:contentId|videoId)":"([\w-]{11})"/)?.[1];
          if (ids.has(id)) items.splice(index, 1);
        }
      }
      selectionChanged();
    }
    try {
      // Finish any queued unlike/like pair before removing a selected video.
      await likedState.session?.queue.flush();
      likedState.session = undefined;
      if (!active() || likedState.cancelRemoval) return;
      entries = likedEntries().filter(entry => requested.has(entry.id));
      progress.show(getMessages().removeVideos, 0, entries.length);
      onLikedChanged();
      await removeLikedItems(entries, entry => request('/youtubei/v1/like/removelike', { target: { videoId: entry.id } }), {
        active: () => active() && !likedState.cancelRemoval,
        onResult: (entry, error) => {
          done++;
          if (!error) { removed++; pending.push(entry); }
          else console.warn('[multi-select] Un-like failed:', entry.id, error);
          if (active()) {
            progress.show(getMessages().removeVideos, done, entries.length);
            if (!frame) frame = window.requestAnimationFrame(flush);
          }
        },
      });
    } finally {
      window.cancelAnimationFrame(frame);
      flush();
      recordRemoved(removed);
      likedState.removing = false;
      if (active()) {
        progress.hide();
        onLikedFinished();
        notify(`${removed === entries.length ? '✔️' : '👎'}   ${getMessages().removeVideos} (${removed}/${entries.length})`);
      }
    }
  }

  // Saved Shorts uses each card's removal feedback token, not the playlist edit API.
  async function removeSavedShorts() {
    if (shortsRemoving) return;
    const items = view.contents() ?? [];
    const entries = selectedRows().map(({ checkbox, row }) => ({ id: view.videoId(checkbox), row }));
    const page = window.location.href;
    const active = () => !isDestroyed() && view.isSavedShorts() && window.location.href === page;
    shortsRemoving = true;
    let removed = 0;
    try {
      for (const { id, row } of entries) {
        if (!active()) break;
        try {
          const token = savedShortsRemovalToken(items, id) || savedShortsRemovalToken(row.data ?? row.__data?.data, id);
          if (token) await request('/youtubei/v1/feedback', { feedbackTokens: [token] });
          else await removeSavedShortViaMenu(row, active);
          if (!active()) break;
          row.remove();
          for (let index = items.length - 1; index >= 0; index--) {
            const matches = token ? savedShortsRemovalToken(items[index], id) === token :
              ['contentId', 'videoId'].some(key => JSON.stringify(items[index]).includes(`"${key}":"${id}"`));
            if (matches) items.splice(index, 1);
          }
          removed++;
        } catch (error) {
          console.warn('[multi-select] Remove from saved shorts failed:', error);
          if (active()) notify('👎   ' + (error?.message || getMessages().invalidData));
          break;
        }
      }
    } finally {
      shortsRemoving = false;
      recordRemoved(removed);
      selectionChanged();
    }
    if (removed && active()) notifyRemoved(removed);
  }

  return {
    capturePlaylistRows, removeHistory, removeLiked, removeSavedShorts,
    get shortsRemoving() { return shortsRemoving; },
  };
}
