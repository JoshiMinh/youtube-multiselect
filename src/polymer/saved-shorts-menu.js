// Use YouTube's own command when modern cards don't expose a feedback token.
// Match the rendered trash icon, never menu position or translated text.
export const savedShortsDeletePath = 'M19 3h-4V2a1 1 0 00-1-1h-4a1 1 0 00-1 1v1H5a2 2 0 00-2 2h18a2 2 0 00-2-2ZM6 19V7H4v12a4 4 0 004 4h8a4 4 0 004-4V7h-2v12a2 2 0 01-2 2H8a2 2 0 01-2-2Zm4-11a1 1 0 00-1 1v8a1 1 0 102 0V9a1 1 0 00-1-1Zm4 0a1 1 0 00-1 1v8a1 1 0 002 0V9a1 1 0 00-1-1Z';

export async function removeSavedShortViaMenu(row, active, timeout = 10000) {
  const document = row.ownerDocument;
  const window = document.defaultView;
  const waitFor = predicate => new Promise((resolve, reject) => {
    const check = () => {
      if (!active()) return finish(new Error('Saved Shorts changed during removal'));
      const result = predicate();
      if (result) finish(null, result);
    };
    const finish = (error, result) => {
      observer.disconnect();
      window.clearTimeout(timer);
      error ? reject(error) : resolve(result);
    };
    const observer = new window.MutationObserver(check);
    const timer = window.setTimeout(() => finish(new Error('YouTube did not confirm Saved Shorts removal')), timeout);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true });
    check();
  });
  const trigger = row.querySelector('.shortsLockupViewModelHostOutsideMetadataMenu button');
  if (!trigger || !active() || !row.isConnected) throw new Error('Saved Shorts menu unavailable');
  // Exclude menus already open for another card.
  const existing = new Set([...document.querySelectorAll('[role="menu"]')].filter(menu => menu.getClientRects().length));
  trigger.click();
  const action = await waitFor(() => {
    const actions = [...document.querySelectorAll('yt-list-view-model[role="menu"]')]
      .filter(menu => !existing.has(menu) && menu.getClientRects().length)
      .flatMap(menu => [...menu.querySelectorAll('yt-list-item-view-model')])
      .filter(item => [...item.querySelectorAll('svg path')].some(path => path.getAttribute('d') === savedShortsDeletePath))
      .map(item => item.querySelector('button[role="menuitem"]')).filter(Boolean);
    return actions.length === 1 && actions[0];
  });
  if (!active() || !row.isConnected) throw new Error('Saved Shorts changed during removal');
  action.click();
  // Never hide a failed removal ourselves or treat a closed menu as success.
  await waitFor(() => !row.isConnected);
}
