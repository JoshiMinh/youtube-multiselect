import { copyFile, mkdir, readdir, rm, rmdir } from 'node:fs/promises';
import path from 'node:path';
import { defineConfig } from 'wxt';

const localesDir = path.resolve('src/_locales');

export default defineConfig({
  publicDir: 'assets',
  zip: {
    excludeSources: ['test-results/**', 'playwright-report/**', 'blob-report/**', 'coverage/**', '*.log'],
  },
  suppressWarnings: {
    firefoxDataCollection: true,
  },
  hooks: {
    'zip:start': (wxt) => {
      // WXT excludes test/spec files by default. Keep the source archive's
      // documented test commands usable alongside its build inputs.
      wxt.config.zip.excludeSources = wxt.config.zip.excludeSources.filter(
        pattern => pattern !== '**/*.+(test|spec).?(c|m)+(j|t)s?(x)',
      );
    },
    'build:publicAssets': async (_wxt, files) => {
      for (const locale of await readdir(localesDir, { withFileTypes: true })) {
        if (!locale.isDirectory()) continue;
        files.push({
          absoluteSrc: path.join(localesDir, locale.name, 'messages.json'),
          relativeDest: `_locales/${locale.name}/messages.json`,
        });
      }
    },
    // A config restart replaces the watcher; attach on every start.
    'server:started': (wxt, server) => {
      server.watcher.add(localesDir);
      server.watcher.on('all', (event, file) => {
        const relative = path.relative(localesDir, path.resolve(file));
        if (relative.startsWith('..') || path.isAbsolute(relative) || path.basename(relative) !== 'messages.json') return;
        if (!['add', 'change', 'unlink'].includes(event)) return;
        const destination = path.join(wxt.config.outDir, '_locales', relative);
        void (async () => {
          if (event === 'unlink') {
            await rm(destination, { force: true });
            // Chromium rejects a locale folder whose messages file is missing.
            await rmdir(path.dirname(destination)).catch(error => {
              if (error.code !== 'ENOENT' && error.code !== 'ENOTEMPTY') throw error;
            });
          }
          else {
            await mkdir(path.dirname(destination), { recursive: true });
            await copyFile(file, destination);
          }
          server.ws.send('wxt:reload-extension');
        })().catch(error => wxt.logger.error('Failed to update locale:', error));
      });
    },
  },
  manifest: ({ browser }) => ({
    name: '__MSG_extensionName__',
    description: '__MSG_extensionDescription__',
    default_locale: 'en',
    author: 'Joshi Minh',
    permissions: ['storage'],
    icons: { 24: 'icon_24.png', 48: 'icon_48.png', 96: 'icon_96.png', 128: 'icon_128.png' },
    action: { default_icon: { 24: 'icon_24.png', 48: 'icon_48.png' } },
    commands: {
      toggleMultiSelectMode: {
        description: '__MSG_toggleMultiSelectMode__',
        suggested_key: { default: 'Ctrl+Q' },
      },
      togglePlaylistGuide: {
        description: '__MSG_togglePlaylistGuide__',
        suggested_key: { default: 'Ctrl+I' },
      },
    },
    web_accessible_resources: [{
      resources: ['polymer.js'],
      matches: ['https://www.youtube.com/*', 'https://music.youtube.com/*'],
    }],
    ...(browser === 'firefox' && {
      browser_specific_settings: { gecko: {
        id: 'youtube-multiselect@local',
        data_collection_permissions: { required: ['none'] },
      } },
    }),
  }),
});
