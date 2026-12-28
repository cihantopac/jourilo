import { EventEmitter } from 'node:events';
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { type Restless, waitForIdle, watchTraffic } from '../../src/browser/idle.js';

/** A page that never goes idle by Playwright's measure, with requests started and ended by hand. */
function busyPage() {
  const page = new EventEmitter() as EventEmitter & { waitForLoadState: Page['waitForLoadState'] };
  page.waitForLoadState = ((_s: string, o: { timeout: number }) =>
    new Promise((_, no) =>
      setTimeout(() => no(new Error('timeout')), o.timeout),
    )) as Page['waitForLoadState'];
  const request = (url: string, type = 'fetch') => {
    const r = { url: () => url, resourceType: () => type };
    page.emit('request', r);
    return () => page.emit('requestfinished', r);
  };
  return { page: page as unknown as Page, request };
}

const timed = async (run: () => Promise<boolean>) => {
  const from = Date.now();
  const idle = await run();
  return { idle, ms: Date.now() - from };
};

describe('waiting for a page to go quiet', () => {
  it('waits in full once, then not again for the request that never ends', async () => {
    const restless: Restless = new Set();
    const first = busyPage();
    const seen = watchTraffic(first.page);
    first.request('https://a.example/track?id=1');
    expect((await timed(() => waitForIdle(first.page, 1500, seen, restless))).ms).toBeGreaterThan(1400);
    expect([...restless]).toEqual(['https://a.example/track']);

    const second = busyPage();
    const again = watchTraffic(second.page);
    second.request('https://a.example/track?id=2');
    const later = await timed(() => waitForIdle(second.page, 3000, again, restless));
    expect(later.idle).toBe(false);
    expect(later.ms).toBeLessThan(1200);
  });

  it('still waits for a request it has not seen before', async () => {
    const restless: Restless = new Set(['https://a.example/track']);
    const { page, request } = busyPage();
    const traffic = watchTraffic(page);
    request('https://a.example/track');
    const done = request('https://a.example/products');
    setTimeout(done, 700);
    expect((await timed(() => waitForIdle(page, 4000, traffic, restless))).ms).toBeGreaterThan(1150);
  });

  it('never remembers a script, a style, an image or a font', async () => {
    const restless: Restless = new Set();
    const { page, request } = busyPage();
    const traffic = watchTraffic(page);
    for (const type of ['script', 'stylesheet', 'image', 'font']) request(`https://a.example/${type}`, type);
    await waitForIdle(page, 300, traffic, restless);
    expect(restless.size).toBe(0);
  });

  it('remembers an address that is asked again and again', async () => {
    const restless: Restless = new Set();
    const { page, request } = busyPage();
    const traffic = watchTraffic(page);
    const timer = setInterval(() => request('https://a.example/poll')(), 100);
    await waitForIdle(page, 600, traffic, restless);
    clearInterval(timer);
    expect([...restless]).toEqual(['https://a.example/poll']);
  });
});
