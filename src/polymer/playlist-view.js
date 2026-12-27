import { playlistContents, playlistSetVideoId } from './playlist.js';
import { channelName } from './channel-name.js';

// The v2 Short wraps the plain element; only the outer card owns a checkbox.
export const modernRowSelectors = [
  'yt-lockup-view-model',
  'ytm-shorts-lockup-view-model-v2',
  'ytm-shorts-lockup-view-model:not(ytm-shorts-lockup-view-model-v2 > ytm-shorts-lockup-view-model)',
];
export const modernRowSelector = modernRowSelectors.join(', ');

export function rowContainer(row) {
  // A one-item list must never resolve to an ancestor such as <html>.
  return row.matches(modernRowSelector) ? row.closest('ytd-rich-item-renderer') || row : row;
}

export function lockupVideoId(row) {
  const href = row.querySelector('a[href*="/watch?v="], a[href^="/shorts/"]')?.getAttribute('href');
  return (href?.match(/[?&]v=([\w-]{11})/) || href?.match(/^\/shorts\/([\w-]{11})/))?.[1];
}

function editIdFromData(data) {
  return data?.playlistItemData?.playlistSetVideoId || data?.setVideoId || data?.playlistSetVideoId ||
    JSON.stringify(data)?.match(/"(?:setVideoId|playlistSetVideoId)":"([^"]+)"/)?.[1];
}

function videoProperty(data, key) {
  return data.playlistId ? (data[key] = data.videos?.[0]?.childVideoRenderer?.[key]) : data[key];
}

function musicRowData(row) {
  const data = row.data ?? {};
  const column = index => data.flexColumns?.[index]?.musicResponsiveListItemFlexColumnRenderer?.text;
  return { ...data, title: data.title ?? column(0), shortBylineText: data.shortBylineText ?? column(1) };
}

// YouTube's modern cards expose links and metadata instead of Polymer row data.
export function createPlaylistView({ window, document, isMusic, pageSelector, checkboxSelector, selectedSelector }) {
  const isHistory = () => window.location.pathname === '/feed/history';
  const isPlaylist = () => window.location.pathname === '/playlist';
  const playlistList = () => !isMusic && isPlaylist()
    ? document.querySelector(`${pageSelector}[page-subtype="playlist"] ytd-playlist-video-list-renderer`) : null;
  // Playlist pages also contain suggested videos rendered with the very same
  // ytd-playlist-video-renderer element. Only the playlist list is editable.
  const isPlaylistItem = row => {
    const list = playlistList();
    return !list || list.contains(row);
  };
  const isVisible = checkbox => {
    const row = checkbox.parentElement?.parentElement;
    return row && isPlaylistItem(row) && !row.closest('[hidden], [is-hidden]') && row.getClientRects().length > 0;
  };
  const checkboxes = () => [...document.querySelectorAll(checkboxSelector)].filter(isVisible);
  const selection = () => [...document.querySelectorAll(selectedSelector)].filter(isVisible);
  const firstSelected = () => selection()[0];
  const hasSelection = () => Boolean(firstSelected());
  const data = () => isMusic
    ? document.querySelector('ytmusic-playlist-shelf-renderer')?.data
    : document.querySelector(`${pageSelector}[page-subtype="playlist"]`)?.data ??
      document.querySelector(`${pageSelector}[page-subtype="playlist"]`)?.__data?.data;
  const header = () => data()?.header?.playlistHeaderRenderer ?? (isMusic ? data() :
    document.querySelector(`${pageSelector}[page-subtype="playlist"] ytd-playlist-video-list-renderer`)?.data);
  const contents = () => isMusic ? data()?.contents : playlistContents(data());
  const playlistId = () => header()?.playlistId ?? new URLSearchParams(window.location.search).get('list');

  function findSetVideoId(id, checkbox) {
    const matches = id && contents()?.filter?.(item => {
      const json = JSON.stringify(item);
      return json.includes(`"contentId":"${id}"`) || json.includes(`"videoId":"${id}"`);
    });
    const occurrence = checkbox ? checkboxes().filter(candidate => videoId(candidate) === id).indexOf(checkbox) : 0;
    const item = matches?.[Math.max(0, occurrence)];
    return playlistSetVideoId(item, id) || editIdFromData(item);
  }

  function lockupData(row) {
    const runs = selector => ({ runs: [{ text: row.querySelector(selector)?.textContent?.trim() ?? '' }] });
    const percent = parseFloat(row.querySelector('[class*="WatchedProgressBarSegment"]')?.style.width);
    const raw = row.data ?? row.__data?.data ?? {};
    return {
      ...raw,
      videoId: lockupVideoId(row),
      get setVideoId() {
        return playlistSetVideoId(row.data ?? row.__data?.data, lockupVideoId(row));
      },
      isPlayable: true,
      title: row.querySelector('h3') ? runs('h3') : raw.title,
      shortBylineText: raw.shortBylineText ?? { runs: [{ text: channelName(raw, row) }] },
      thumbnailOverlays: isNaN(percent) ? raw.thumbnailOverlays ?? []
        : [{ thumbnailOverlayResumePlaybackRenderer: { percentDurationWatched: percent } }],
    };
  }

  function adaptRow(row, getData = lockupData) {
    return new Proxy(row, {
      get(target, key) {
        if (key === 'data') return getData(target);
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  }

  function rowFromCheckbox(checkbox) {
    const row = checkbox?.parentElement?.parentElement || checkbox?.__dataHost?.__dataHost ||
      checkbox?.getRootNode?.()?.host?.parentElement;
    return row?.matches?.(modernRowSelector) ? adaptRow(row)
      : isMusic && row?.matches?.('ytmusic-responsive-list-item-renderer') ? adaptRow(row, musicRowData) : row;
  }

  function videoId(checkbox) {
    const row = checkbox.parentElement?.parentElement;
    if (row?.matches(modernRowSelector)) return lockupVideoId(row);
    const item = rowFromCheckbox(checkbox);
    const data = item?.data ?? item?.__data?.data;
    return (isMusic ? data?.playlistItemData?.videoId : data && videoProperty(data, 'videoId')) ||
      (row && lockupVideoId(row));
  }

  function directEditId(checkbox) {
    const item = rowFromCheckbox(checkbox);
    const data = item?.data ?? item?.__data?.data;
    return editIdFromData(data);
  }
  function editId(checkbox) {
    return directEditId(checkbox) || findSetVideoId(videoId(checkbox), checkbox);
  }

  const isPlayable = checkbox => isMusic || checkbox.parentElement?.parentElement?.matches(modernRowSelector) || rowFromCheckbox(checkbox).data.isPlayable;
  const selectedVideoIds = (items = selection()) => (isPlaylist() ? [...items].filter(isPlayable) : [...items]).map(videoId);
  const isEditable = () => (isMusic && Boolean(playlistId())) || header()?.isEditable || isHistory() ||
    (isPlaylist() && (playlistId() === 'WL' || contents()?.some?.(item => /"(?:setVideoId|playlistSetVideoId)"/.test(JSON.stringify(item)))));
  const isLiked = () => isPlaylist() && playlistId() === 'LL' && new URLSearchParams(window.location.search).get('list') === 'LL';
  const isSavedShorts = () => playlistId() === 'YS';

  return {
    isHistory, isPlaylist, checkboxes, selection, firstSelected, hasSelection,
    rowFromCheckbox, videoId, editId, directEditId, isPlayable, selectedVideoIds, isPlaylistItem,
    data, header, contents, playlistId, isEditable, isLiked, isSavedShorts,
  };
}
