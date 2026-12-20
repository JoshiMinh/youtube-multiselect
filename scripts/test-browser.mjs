import { readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = new URL('../tests/browser/', import.meta.url);
const firefox = process.argv.includes('--firefox');
const env = { ...process.env, MSFY_TEST_BROWSER: firefox ? 'firefox' : 'chromium', MSFY_TEST_TARGET: firefox ? 'firefox-mv2' : 'chrome-mv3' };
for (const file of (await readdir(directory)).filter(file => file.endsWith('.mjs')).sort()) {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL(file, directory))], {
    cwd: root, env, stdio: 'inherit', windowsHide: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
