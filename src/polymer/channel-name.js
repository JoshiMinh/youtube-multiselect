const text = value => typeof value === 'string' ? value :
  value?.simpleText ?? value?.runs?.map(run => run.text ?? '').join('') ?? value?.content ?? '';

export function channelName(data, row) {
  const metadata = data?.metadata?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel ??
    data?.lockupMetadataViewModel?.metadata?.contentMetadataViewModel;
  const firstPart = metadata?.metadataRows?.[0]?.metadataParts?.[0]?.text;
  const normalize = value => text(value).split(/\s+[·•‧]\s+/)[0].trim().normalize('NFC');
  for (const value of [data?.shortBylineText, data?.longBylineText, data?.ownerText, firstPart]) {
    const name = normalize(value);
    if (name) return name;
  }
  for (const selector of [
    'ytd-channel-name a, #channel-name a, a[href^="/@"]',
    'ytd-channel-name, #channel-name, #byline',
    'yt-content-metadata-view-model a, yt-content-metadata-view-model .yt-content-metadata-view-model__metadata-text',
    'yt-content-metadata-view-model',
  ]) {
    const name = normalize(row?.querySelector(selector)?.textContent);
    if (name) return name;
  }
  return '';
}
