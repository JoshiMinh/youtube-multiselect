<p align="center">
  <img src="assets/icon_logo.svg" alt="Youtube Multiselect logo" width="96" height="96">
</p>

# Youtube Multiselect

Youtube Multiselect is a browser extension for selecting and managing multiple
videos at once on YouTube and YouTube Music.

It adds batch controls to playlists, Watch Later, subscriptions, search results,
and other video lists. The interface follows YouTube's light and dark themes and
keeps preferences in the local browser profile.

## What it can do

- Select individual videos with the mouse or keyboard.
- Select all videos or select by title, channel, or watched progress.
- Select videos shorter or longer than a duration such as `5:00` or `1:05:00`.
- Use the filter's title/channel/watched/duration tabs, inline validation, and
  match feedback. Filter results are added to the current selection.
- Search for duplicate videos, including in the reverse direction.
- Copy, cut, and paste videos between playlists.
- Add videos to a playlist, Watch Later, or the queue.
- Like a video from YouTube's regular three-dot menu, or like a selection.
- Move selected videos to the top or bottom of an editable playlist.
- Move selected videos or Shorts up or down one position in an editable playlist.
- Remove selected videos and optionally skip the removal confirmation.
- Group selected videos by channel or reverse playlist order.
- Sort selected videos by duration or upload date, with unknown values last.
- Drag and reorder Liked Videos, including selected blocks, with mouse or
  keyboard controls. Repeated edits are combined while changes save.
- Sort, group, reverse, and remove selections in Liked Videos while retaining
  the selection for the next action. Failed removals remain selected for retry.
- Follow bulk progress and cancel remaining work. Bulk removal uses up to four
  requests at once; successful changes do not reload the playlist.
- Load an entire playlist before selecting videos.
- Keep a selection while copying and optionally display video indexes.
- Show modern playlist video and Shorts indexes on hover, keyboard focus, or
  during selection mode. Numbers follow the loaded items in the active view.
- Sort playlist names.
- Use a floating action bar at the bottom center, bottom left, or a custom
  position.
- Keep its menu anchored with an 8px gap, automatic placement, and scrolling
  when the available window height is limited.
- Configure the extension through the options page.
- Use the interface in 14 languages.

The options page includes the complete keyboard shortcut reference and settings
for selection behavior, playlist display, and the action bar.

Liked Videos is ordered by like time. Persistent reordering refreshes the like
timestamps of the smallest necessary set of videos. Cancellation finishes an
in-flight unlike/like pair before stopping, and retains completed changes.
Sorting uses the metadata exposed in the current view; relative upload dates
are approximate and currently parsed in English and Japanese.

## Privacy

Youtube Multiselect processes the video and playlist information needed to carry
out actions that you request on YouTube and YouTube Music. Preferences and
interface state are stored locally through the browser storage API.

The extension does not operate a remote analytics service, sell personal
information, or transfer user data to third parties. It does not collect
passwords, payment information, messages, health information, or precise
location data.

Read the complete policy in [privacy.html](privacy.html).

## Install from a local build

### Requirements

- Node.js
- pnpm
- Chromium or Firefox for loading an unpacked extension

### Chromium

```bash
pnpm install
pnpm build
```

Open `chrome://extensions`, enable Developer mode, select **Load unpacked**,
and choose `.output/chrome-mv3`.

If an earlier build was loaded from another location, open a new YouTube tab
after loading the new build. Existing tabs usually reconnect without a refresh.

### Firefox

```bash
pnpm install
pnpm build:firefox
```

Open `about:debugging`, choose **This Firefox**, select **Load Temporary Add-on**,
and load the generated extension from `.output/firefox-mv2`.

## Development

Start WXT in development mode:

```bash
pnpm dev
```

WXT provides hot reload while developing the extension. The options page is
defined in [entrypoints/options/index.html](entrypoints/options/index.html).
Settings behavior is defined in [src/options.js](src/options.js).

Keep Developer mode enabled in the Chromium profile used for development.
An unpacked extension can load initially and then become disabled on its first
automatic reload if Developer mode is off.

Run the type checker:

```bash
pnpm typecheck
```

Create a production build:

```bash
pnpm build
```

Build the Firefox variant:

```bash
pnpm build:firefox
```

Create a package for store upload:

```bash
pnpm zip
```

Create a Firefox package:

```sh
pnpm zip:firefox
```

Published GitHub releases include production ZIPs for Chrome and Firefox.

## Tests

### Regression checks

Run these commands from the repository root:

```bash
pnpm build
pnpm build:firefox
pnpm typecheck
pnpm test
pnpm test:browser
```

The unit tests in `tests/unit/` include checks against both built browser
variants. By default, browser tests use the Chromium build and local YouTube fixtures;
they do not edit a real playlist. Install Playwright Chromium first if needed:

```bash
pnpm exec playwright install chromium
```

Run the same fixture suite in Firefox against the Firefox build with:

```bash
pnpm exec playwright install firefox
pnpm build:firefox
pnpm test:browser:firefox
```

`pnpm test:browser` runs every `.mjs` file in `tests/browser/` in filename order
and stops at the first failure. Shared browser setup, bundle loading, message
catalogs, and session mocks live in `tests/helpers/browser.mjs`. Keep individual
scenarios in `tests/browser/` and static fixtures in `tests/fixtures/`.

Run `pnpm test:dev` to check development reloads. It copies the extension into a
temporary project, starts WXT, and loads the development build in an isolated
Chromium profile. The check enables Developer mode through that profile's UI,
then verifies runtime changes, selection after reload, locale updates and removal,
restoration, and locale watching after a WXT restart. Your working source files
and browser profile are left intact.
The result is saved to `.output/validation/development-reload.json`.

Browser checks cover playlist actions, matching selection-box heights,
content-script reinjection, worker reconnection, modern indexes, and rendering
under enforced Trusted Types. They also cover Liked Videos dragging, queued
edits, bulk sorting/removal, cancellation, partial failures, and large-list
performance. The performance checks count list scans and geometry reads:
unrelated playback updates must do neither, and a thumbnail resize or new card
must only measure the affected card.

### Live smoke test

After creating a Chromium build, the Playwright smoke test loads it in a
persistent Chromium context and opens a public YouTube playlist while checking
for extension-related page errors:

```bash
node smoke.mjs
```

The smoke test requires Playwright's Chromium channel to be available locally.
It uses a public playlist and does not sign in to YouTube.

## Repository structure

| Path | Purpose |
| --- | --- |
| `entrypoints/background.ts` | Background service worker and extension events |
| `entrypoints/content/index.ts` | Content-script entrypoint and page-script bridge |
| `entrypoints/content/style.css` | Content-script styles |
| `entrypoints/options/index.html` | Settings and keyboard-shortcuts page |
| `entrypoints/polymer.js` | WXT entrypoint for the page runtime |
| `src/options.js` | Options-page behavior |
| `src/options.css` | Options-page styles |
| `src/polymer/core.js` | Runtime wiring, selection controls, menus, dialogs, and action bar |
| `src/polymer/playlist-view.js` | Playlist data access, row adapters, and selection queries |
| `src/polymer/playlist.js` | Playlist data traversal, removal-token lookup, and step moves |
| `src/polymer/collection-removal.js` | History, playlist, Liked Videos, and Saved Shorts removal workflows |
| `src/polymer/liked-*.js` | Liked Videos ordering, work queue, dragging, and progress |
| `src/_locales/` | Translations |
| `assets/` | Static extension logo and icons |
| `tests/unit/` | Unit and built-background regression tests |
| `tests/browser/` | Browser regression scenarios against local fixtures |
| `tests/helpers/` | Shared browser-test setup and loaders |
| `tests/development/` | Isolated development rebuild and browser reload checks |
| `tests/fixtures/` | Static browser-test fixtures |
| `scripts/test-browser.mjs` | Browser-test discovery and sequential runner |
| `index.html` | Project overview page |
| `privacy.html` | Privacy policy |
| `site.css` | Shared styles for the project pages |
| `smoke.mjs` | Chromium Playwright smoke test |
| `wxt.config.ts` | WXT and extension manifest configuration |

## Architecture notes

The content script runs on YouTube and YouTube Music pages and injects the
page-side script that interacts with the video-list UI. The background service
worker handles extension-level events. The options page stores preferences
through the browser storage API.

WXT builds `entrypoints/polymer.js` and its dependencies into one `polymer.js`
file in each browser's output directory. The content script injects that file
using the existing message protocol and teardown flow. WXT tracks the page
runtime's dependencies as part of the extension build.

`wxt.config.ts` adds locale catalogs directly from `src/_locales/` to the output
through WXT's public-assets hook. Its development watcher copies changed
catalogs to the active output and requests an extension reload. Builds do not
write the page bundle or locale copies into `assets/`.

Firefox packaging also creates a source ZIP with build inputs and regression
tests, so the documented build and test commands remain available after extraction.

`playlist-view.js` adapts legacy Polymer rows, modern video and Shorts cards,
and YouTube Music rows to the runtime's selection operations. It owns playlist
data access, visibility checks, and video/edit ID lookup. `core.js` wires these
adapters to the controls and runtime lifecycle.

`collection-removal.js` coordinates collection-specific removal operations with
injected request, progress, and UI callbacks. Editable playlists use playlist
edits, History and Saved Shorts use feedback endpoints, and Liked Videos uses
unlike requests. Failed Saved Shorts removals retain their selection for retry.

The extension uses the browser's existing signed-in session to perform actions
that the user initiates. It does not provide a separate YouTube API service or
backend.

Liked Videos ordering, bulk request coordination, drag controls, and progress
feedback are isolated in the `src/polymer/liked-*.js` modules. Removal and reorder
workflows share explicit state so a removal waits for an in-flight unlike/like
pair. Ordering requests remain serial; independent Liked Videos removals use
bounded concurrency.

Page UI is constructed with DOM nodes and text rather than parsed HTML strings.
The extension does not create a page-wide Trusted Types policy or restrict
features by account identity. Startup removes obsolete account-restriction data
from earlier versions without resetting other preferences.

## Localization

Translations live under [src/_locales](src/_locales). English is the
default locale. When adding a user-facing message, add the message to the
English catalog first and update the other locale files as appropriate.

## Attribution and licensing

This project builds on the original Multiselect for YouTube extension by
Pollux. The page-side runtime in `src/polymer/core.js`, the adapters and removal
workflows extracted into `src/polymer/playlist-view.js` and
`src/polymer/collection-removal.js`, and the translations in `src/_locales/`
derive from that work.

The repository license applies only to files identified as original work by
the copyright holder. See [LICENSE](LICENSE) for the precise scope and the
licensing terms. Material derived from the original extension remains subject
to the terms set by its original author.

## Support

Report bugs, request features, and ask questions in the
[GitHub issue tracker](https://github.com/JoshiMinh/youtube-multiselect/issues).
