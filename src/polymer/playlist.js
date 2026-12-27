// Read the active playlist view, including Shorts tabs and nested rich grids.
export function playlistTab(data) {
  const tabs = data?.contents?.twoColumnBrowseResultsRenderer?.tabs ??
    data?.contents?.singleColumnBrowseResultsRenderer?.tabs ?? [];
  return tabs.find((tab) => tab.tabRenderer?.selected)?.tabRenderer ?? tabs[0]?.tabRenderer;
}

export function playlistContents(data) {
  const content = playlistTab(data)?.content ?? data?.contents;
  const find = (node) => {
    if (!node || typeof node !== 'object') return;
    for (const key of ['playlistVideoListRenderer', 'richGridRenderer']) {
      if (node[key]?.contents) return node[key].contents;
    }
    if (node.itemSectionRenderer?.contents) {
      const contents = node.itemSectionRenderer.contents;
      return contents.map(find).find(Boolean) ?? contents;
    }
    for (const value of Object.values(node)) {
      const items = find(value);
      if (items) return items;
    }
  };
  return find(content);
}

// Find a removal token inside its own menu item, independently of JSON key order.
// Other menu actions (for example, reporting a Short) can carry feedback tokens too.
export function savedShortsRemovalToken(data, videoId) {
  const visit = (node, find) => {
    if (!node || typeof node !== 'object') return;
    const result = find(node);
    if (result) return result;
    for (const value of Object.values(node)) {
      const result = visit(value, find);
      if (result) return result;
    }
  };
  const deleteIcon = (node) => ['imageName', 'iconType', 'iconName'].some(key => node[key] === 'DELETE');
  const hasDeleteIcon = (node) => node && typeof node === 'object' && !Array.isArray(node) &&
    (deleteIcon(node) || Object.values(node).some(hasDeleteIcon));
  const tokenInMenu = (node) => {
    if (Array.isArray(node)) {
      for (const item of node) {
        const token = tokenInMenu(item);
        if (token) return token;
      }
      return;
    }
    if (!node || typeof node !== 'object') return;
    // Recurse first so a token cannot be taken from a neighbouring menu item.
    for (const value of Object.values(node)) {
      const token = tokenInMenu(value);
      if (token) return token;
    }
    if (hasDeleteIcon(node)) {
      return visit(node, value => typeof value.feedbackToken === 'string' && value.feedbackToken);
    }
  };
  return visit(data, node => (node.videoId === videoId || node.contentId === videoId) && tokenInMenu(node));
}

export function playlistSetVideoId(data, videoId) {
  if (!data || !videoId) return;
  if (Array.isArray(data)) {
    for (const item of data) {
      const id = playlistSetVideoId(item, videoId);
      if (id) return id;
    }
  } else if (typeof data === 'object') {
    // Match an item before looking for its edit ID; duplicate videos may have different IDs.
    if (data.videoId === videoId || data.contentId === videoId) {
      const id = JSON.stringify(data).match(/"(?:setVideoId|playlistSetVideoId)":"([^"]+)"/)?.[1];
      if (id) return id;
    }
    for (const value of Object.values(data)) {
      const id = playlistSetVideoId(value, videoId);
      if (id) return id;
    }
  }
}

// Match playlist entries in order so repeated videos retain distinct edit IDs.
export function playlistEditIds(items, videoIds) {
  const entries = [];
  for (const item of items ?? []) {
    const renderer = item.playlistVideoRenderer ?? item.playlistPanelVideoRenderer ??
      item.richItemRenderer?.content?.lockupViewModel ?? item.richItemRenderer?.content?.shortsLockupViewModel ??
      item.lockupViewModel ?? item;
    const videoId = renderer.videoId ?? renderer.contentId ?? renderer.playlistItemData?.videoId;
    if (videoId) entries.push({ videoId, editId: playlistSetVideoId(renderer, videoId) ||
      renderer.playlistItemData?.playlistSetVideoId || renderer.setVideoId || renderer.playlistSetVideoId });
  }
  let index = 0;
  return videoIds.map(videoId => {
    const found = entries.findIndex((entry, i) => i >= index && entry.videoId === videoId);
    if (found < 0) return undefined;
    index = found + 1;
    return entries[found].editId;
  });
}

// Move every selected run by one visible item, keeping the selection's relative order.
export function stepMove(items, selected, direction) {
  const order = items.slice();
  const actions = [];
  const indexes = order.map((_, index) => index);
  if (direction === 'down') indexes.reverse();
  for (const index of indexes) {
    const next = index + (direction === 'up' ? -1 : 1);
    if (!selected.has(order[index]) || next < 0 || next >= order.length || selected.has(order[next])) continue;
    const id = order[index];
    [order[index], order[next]] = [order[next], order[index]];
    actions.push({
      action: 'ACTION_MOVE_VIDEO_AFTER',
      setVideoId: id,
      ...(next > 0 ? { movedSetVideoIdPredecessor: order[next - 1] } : {}),
    });
  }
  return { order, actions };
}
