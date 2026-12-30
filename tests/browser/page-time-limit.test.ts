import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, chromium } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { interactionLimit } from '../../src/audit/engine.js';
import { capturePage } from '../../src/browser/capture.js';
import { keyboardWalk } from '../../src/browser/keyboard.js';

// Every move of the focus keeps the page busy, like a page whose frames take seconds to draw.
const busy = (ms: number) =>
  `<script>addEventListener('focusin',()=>{const end=performance.now()+${ms};while(performance.now()<end);})</script>`;
const LINKS = 30;
const html = `<!doctype html><html lang="en"><head><title>Slow</title><style>a{display:block}a:focus{outline:3px solid #06c}</style></head>
  <body><h1>Slow page</h1>${Array.from({ length: LINKS }, (_, i) => `<a href="#x${i}">Link ${i}</a>`).join('')}${busy(400)}</body></html>`;
const VIEWPORT = {
  name: 'desktop',
  width: 1000,
  height: 700,
  deviceScaleFactor: 1,
  isMobile: false,
  hasTouch: false,
};

describe('a page that reacts slowly to the keyboard', () => {
  let browser: Browser;
  let server: Server;
  let url: string;
  let runDir: string;
  beforeAll(async () => {
    browser = await chromium.launch();
    server = createServer((_, res) => res.setHeader('content-type', 'text/html').end(html));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    runDir = mkdtempSync(join(tmpdir(), 'jourilo-limit-'));
  });
  afterAll(async () => {
    await browser?.close();
    server?.close();
    rmSync(runDir, { recursive: true, force: true });
  });

  it('ends the walk at its limit and keeps the stops it reached', async () => {
    const page = await browser.newPage();
    await page.setContent(html);
    const started = Date.now();
    const walk = await keyboardWalk(page, { limitMs: 2000 });
    expect(Date.now() - started).toBeLessThan(5000);
    expect(walk.outOfTime).toBe(true);
    expect(walk.stops.length).toBeGreaterThan(0);
    expect(walk.stops.length).toBeLessThan(LINKS);
    await page.close();
  }, 30_000);

  it('says how far the walk came', async () => {
    const context = await browser.newContext();
    const seen = await capturePage(context, url, VIEWPORT, { runDir, axe: false, interactionLimitMs: 3000 });
    await context.close();
    expect(seen.keyboard?.outOfTime).toBe(true);
    expect(seen.errors.filter((e) => e.startsWith('keyboard:'))).toEqual([
      expect.stringMatching(/^keyboard: stopped at its time limit after \d+ of 30 focusable elements/),
    ]);
  }, 30_000);

  it('keeps the page and its pictures when the run is stopped during the walk', async () => {
    const context = await browser.newContext();
    const stop = new AbortController();
    let stoppedAt = 0;
    const seen = await capturePage(context, url, VIEWPORT, {
      runDir,
      axe: false,
      signal: stop.signal,
      onStep: (step) => {
        if (step !== 'keyboard') return;
        setTimeout(() => {
          stoppedAt = Date.now();
          stop.abort('max-duration');
        }, 600);
      },
    });
    expect(Date.now() - stoppedAt).toBeLessThan(3000);
    await context.close();
    expect(seen.screenshot).toBeTruthy();
    expect(seen.probe?.inventory).toBeTruthy();
    expect(seen.keyboard).toBeNull();
    expect(seen.errors).toContain('keyboard: not finished when the run was stopped');
    expect(readdirSync(join(runDir, 'screenshots')).length).toBeGreaterThan(0);
  }, 30_000);
});

describe('a stop during the keyboard check of a normal page', () => {
  it('lets the check finish', async () => {
    const browser = await chromium.launch();
    const runDir = mkdtempSync(join(tmpdir(), 'jourilo-limit-'));
    const quick =
      '<!doctype html><html lang="en"><title>Quick</title><h1>Quick</h1><a href="/a">A</a> <a href="/b">B</a></html>';
    const server = createServer((_, res) => res.setHeader('content-type', 'text/html').end(quick));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const context = await browser.newContext();
    const stop = new AbortController();
    const stopped = { runDir, axe: false, signal: stop.signal };
    const address = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
    const seen = await capturePage(context, address, VIEWPORT, {
      ...stopped,
      interactionLimitMs: 60_000,
      onStep: (step) => {
        if (step === 'keyboard') stop.abort('max-duration');
      },
    });
    await browser.close();
    server.close();
    rmSync(runDir, { recursive: true, force: true });
    expect(seen.keyboard?.completedCycle).toBe(true);
    expect(seen.widgets).not.toBeNull();
    expect(seen.errors).toEqual([]);
  }, 30_000);
});

describe('the time one page may spend on keyboard and widgets', () => {
  it('is a fixed limit without a time budget', () => {
    expect(interactionLimit(null, 12)).toBe(90_000);
  });
  it('is a share of what is left, so that one page cannot use up the budget', () => {
    expect(interactionLimit(480_000, 12)).toBe(30_000);
    expect(interactionLimit(480_000, 1)).toBe(90_000);
    expect(interactionLimit(4_000, 10)).toBe(5_000);
  });
});
