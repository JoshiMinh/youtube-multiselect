import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, firefox } from '@playwright/test';

const projectRoot = new URL('../../', import.meta.url);
const target = process.env.MSFY_TEST_TARGET ?? 'chrome-mv3';
const output = new URL(`.output/${target}/`, projectRoot);
export const outputDirectory = fileURLToPath(output);
export const firefoxTest = process.env.MSFY_TEST_BROWSER === 'firefox';

export const launchBrowser = () => (firefoxTest ? firefox : chromium).launch({ headless: true });

export function collectPageErrors(page) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  return errors;
}

export const readBundle = (file = 'polymer.js') =>
  readFile(new URL(file, output), 'utf8');

export async function readMessages(locale = 'en', { flatten = false } = {}) {
  const catalog = JSON.parse(await readFile(new URL(`src/_locales/${locale}/messages.json`, projectRoot), 'utf8'));
  return flatten ? Object.fromEntries(Object.entries(catalog).map(([key, entry]) => [key, entry.message])) : catalog;
}

export const sessionCookie = (domain = 'www.youtube.com') =>
  ({ name: 'SAPISID', value: 'fixture', domain, path: '/' });

export function installSessionConfig(page) {
  return page.evaluate(() => {
    const values = { LOGGED_IN: true, INNERTUBE_CONTEXT: { client: {} }, INNERTUBE_API_KEY: 'fixture' };
    window.ytcfg = { get: key => values[key] };
  });
}
