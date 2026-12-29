import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { keyboardWalk } from '../../src/browser/keyboard.js';

const BAR = `<div id="bar" style="position:fixed;left:0;right:0;bottom:0;height:85px;background:#222;color:#fff">We use cookies</div>`;
const page_ = (
  css: string,
  body: string,
) => `<!doctype html><html lang="en"><head><title>Smooth</title><style>
  body{margin:0;font:16px/1.4 sans-serif}a{display:block;width:240px;height:24px}
  a:focus{outline:3px solid #06c}.gap{height:900px}${css}</style></head><body>${body}${BAR}</body></html>`;
const spaced = Array.from(
  { length: 10 },
  (_, i) => `<a id="l${i}" href="#x">Link ${i}</a><div class="gap"></div>`,
).join('');

describe('focus covered by other content on a page that scrolls smoothly', () => {
  let browser: Browser;
  let page: Page;
  beforeAll(async () => {
    browser = await chromium.launch();
  });
  afterAll(async () => {
    await browser?.close();
  });

  const obscured = async (html: string) => {
    page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
    await page.setContent(html);
    const walk = await keyboardWalk(page);
    const left = await page.evaluate(() => [
      document.adoptedStyleSheets.length,
      getComputedStyle(document.documentElement).scrollBehavior,
    ]);
    await page.close();
    return {
      ids: walk.stops.filter((s) => s.obscured).map((s) => s.selector),
      stops: walk.stops.length,
      left,
    };
  };

  it('does not report a stop that only passes behind a fixed bar while the page scrolls', async () => {
    const r = await obscured(page_('html{scroll-behavior:smooth}', spaced));
    expect(r.stops).toBe(10);
    expect(r.ids).toEqual([]);
    // The page is left as it was found.
    expect(r.left).toEqual([0, 'smooth']);
  });

  it('does not report it when a script does the scrolling', async () => {
    const script = `<script>document.addEventListener('focusin',(e)=>{const end=e.target.offsetTop-300;let y=Math.max(0,end-420);
      const step=()=>{scrollTo(0,y);if(y<end){y=Math.min(end,y+12);requestAnimationFrame(step)}};step()})</script>`;
    const r = await obscured(page_('', spaced + script));
    expect(r.ids).toEqual([]);
  });

  it('still reports a stop that stays behind the bar', async () => {
    const body = `<a id="top" href="#x">Top</a><div style="height:620px"></div><a id="under" href="#x">Under</a><div class="gap"></div>`;
    const r = await obscured(page_('html{scroll-behavior:smooth}', body));
    expect(r.ids).toEqual(['#under']);
  });
});
