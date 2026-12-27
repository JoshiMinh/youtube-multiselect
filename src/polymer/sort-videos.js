const text = (value) => typeof value === 'string' ? value : value?.simpleText ?? value?.runs?.map((run) => run.text).join('') ?? value?.content ?? '';

// View counts may be exact numbers or abbreviated display labels.
export function videoViews(data, row) {
  for (const value of [data.viewCount, data.viewCountText, data.shortViewCountText]) {
    if (value == null) continue;
    const parsed = parseViews(typeof value === 'number' ? String(value) : text(value));
    if (parsed !== null) return parsed;
  }
  for (const node of row?.querySelectorAll('#metadata-line span, #video-info, yt-content-metadata-view-model') ?? []) {
    const value = node.textContent ?? '';
    if (/\bviews?\b|观看|觀看|視聴|再生|조회|visualiza|aufrufe|vues|просмотр|görüntülen|wyświetle/i.test(value)) {
      const parsed = parseViews(value);
      if (parsed !== null) return parsed;
    }
  }
  return null;
}

export function parseViews(value) {
  const input = String(value).trim().replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  if (/^(no views|keine aufrufe)$/i.test(input)) return 0;
  const match = input.match(/^(\d[\d.,\s\u00a0\u202f]*)(?:\s*(million|billion|trillion|thousand|mil|mi|bi|k|m|b|t|万|萬|億|亿)(?=\s|$|[^\x00-\x7f]))?(?=\s|$|[^\x00-\x7f])/i);
  if (!match) return null;
  const suffix = match[2]?.toLowerCase();
  const multipliers = { k: 1e3, m: 1e6, b: 1e9, t: 1e12, thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12, mil: 1e3, mi: 1e6, bi: 1e9, '万': 1e4, '萬': 1e4, '億': 1e8, '亿': 1e8 };
  let digits = match[1].replace(/\s/g, '');
  if (suffix && /[.,]\d{1,2}$/.test(digits)) digits = digits.replace(/[.,](\d{1,2})$/, '.$1').replace(/,(?=\d{3}(?:\D|$))/g, '');
  else digits = digits.replace(/[.,]/g, '');
  const count = Number(digits) * (multipliers[suffix] ?? 1);
  return Number.isFinite(count) ? Math.round(count) : null;
}

export function videoDuration(data, row) {
  const seconds = Number(data.lengthSeconds);
  if (data.lengthSeconds != null && Number.isFinite(seconds) && seconds >= 0) return seconds;
  const candidates = [text(data.lengthText), ...(data.thumbnailOverlays ?? []).map((overlay) => text(overlay.thumbnailOverlayTimeStatusRenderer?.text)),
    ...Array.from(row?.querySelectorAll('ytd-thumbnail-overlay-time-status-renderer, yt-thumbnail-overlay-badge-view-model, yt-badge-view-model, badge-shape, .yt-badge-shape__text, [class*="badgeShape"], [class*="BadgeText"], #overlays #text') ?? [], (node) => node.textContent)];
  for (const candidate of candidates) {
    const value = candidate.trim().replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
    if (/^\d+(?::\d{2}){1,2}$/.test(value)) return value.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
  }
  return null;
}

export function parseDurationInput(value) {
  const input = String(value).trim();
  if (/^\d+:[0-5]\d$/.test(input)) {
    const [minutes, seconds] = input.split(':').map(Number);
    return minutes * 60 + seconds;
  }
  if (/^\d+:[0-5]\d:[0-5]\d$/.test(input)) {
    const [hours, minutes, seconds] = input.split(':').map(Number);
    return hours * 3600 + minutes * 60 + seconds;
  }
  return null;
}

export function matchesDuration(seconds, threshold, longer) {
  return Number.isFinite(seconds) && Number.isFinite(threshold) && (longer ? seconds > threshold : seconds < threshold);
}

// YouTube localizes relative dates independently of the extension UI language.
// Build patterns from the same locale rules used by the browser, including
// plural forms and languages that put the unit before the number.
let relativePatterns;
const cleanDateText = value => value.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\u00a0\u202f]/g, ' ');
const escapePattern = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*');
function getRelativePatterns() {
  if (relativePatterns) return relativePatterns;
  const units = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800, month: 2629800, year: 31557600 };
  const locales = ['en', 'ja', 'es', 'de', 'fr', 'ru', 'tr', 'pt', 'ko', 'zh', 'pl', 'it'];
  relativePatterns = [];
  if (typeof Intl.RelativeTimeFormat === 'function') for (const locale of locales) {
    const formatter = new Intl.RelativeTimeFormat(locale, { numeric: 'always' });
    for (const [unit, seconds] of Object.entries(units)) for (const count of [1, 2, 5, 11, 21]) {
      const parts = formatter.formatToParts(-count, unit);
      const pattern = parts.map(part => part.type === 'integer' ? '(\\d[\\d,]*)' : escapePattern(cleanDateText(part.value))).join('');
      if (pattern.includes('(\\d[\\d,]*)')) relativePatterns.push([new RegExp(pattern, 'i'), seconds]);
    }
  }
  // YouTube also uses these variants of the Japanese month spelling.
  relativePatterns.push([/(\d[\d,]*)\s*(秒|分|時間|日|週間|か月|ヶ月|カ月|年)前/, null]);
  return relativePatterns;
}

export function exactVideoDate(data, row) {
  for (const value of [data.publishDate, data.uploadDate, data.microformat?.playerMicroformatRenderer?.publishDate, row?.querySelector('time[datetime]')?.getAttribute('datetime')]) {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:$|T)/.test(value) && Number.isFinite(Date.parse(value))) return Date.parse(value);
  }
  return null;
}

function date(data, row, now) {
  const exact = exactVideoDate(data, row);
  if (exact !== null) return exact;
  const metadata = data.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel?.metadataRows ?? [];
  const candidates = [text(data.publishedTimeText), text(data.videoInfo), text(data.dateText),
    ...metadata.flatMap(row => (row.metadataParts ?? []).map(part => text(part.text))),
    ...Array.from(row?.querySelectorAll('yt-content-metadata-view-model, #video-info, #metadata-line, ytd-video-meta-block') ?? [], (node) => node.textContent ?? '')];
  const units = {'秒':1,'分':60,'時間':3600,'日':86400,'週間':604800,'か月':2629800,'ヶ月':2629800,'カ月':2629800,'年':31557600};
  for (const candidate of candidates) {
    const value = cleanDateText(candidate);
    const absolute = value.match(/\b\d{4}-\d{2}-\d{2}\b/);
    if (absolute && Number.isFinite(Date.parse(absolute[0]))) return Date.parse(absolute[0]);
    // Playlist cards commonly display compact ages such as "4y ago".
    const compact = value.match(/\b(\d[\d,]*)\s*(s|sec|m|min|h|hr|d|w|wk|mo|y|yr)s?\s+ago\b/i);
    if (compact) {
      const compactUnits = { s:1, sec:1, m:60, min:60, h:3600, hr:3600, d:86400, w:604800, wk:604800, mo:2629800, y:31557600, yr:31557600 };
      return now - Number(compact[1].replaceAll(',', '')) * compactUnits[compact[2].toLowerCase()] * 1000;
    }
    for (const [pattern, seconds] of getRelativePatterns()) {
      const relative = value.match(pattern);
      if (relative) return now - Number(relative[1].replaceAll(',', '')) * (seconds ?? units[relative[2]]) * 1000;
    }
  }
  return null;
}

export function sortedVideos(items, field, direction, now = Date.now()) {
  const values = items.map((item) => ({ ...item, value: field === 'duration' ? videoDuration(item.data ?? {}, item.row) : field === 'views' ? videoViews(item.data ?? {}, item.row) : date(item.data ?? {}, item.row, now) }));
  const known = values.filter((item) => item.value !== null).length;
  values.sort((a, b) => a.value === null ? (b.value === null ? 0 : 1) : b.value === null ? -1 : (a.value - b.value) * (direction === 'desc' ? -1 : 1));
  return { order: values.map((item) => item.id), known };
}
