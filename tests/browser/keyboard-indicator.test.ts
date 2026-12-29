import { type Browser, chromium } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { keyboardWalk } from '../../src/browser/keyboard.js';

/** The walk photographs only stops whose styles do not show the focus; its verdicts must not depend on that. */
const PAGE = `<!doctype html><html lang="en"><head><title>Indicators</title><style>
  button { outline: none; border: 1px solid #333; background: #eee; margin: 12px; }
  #ring:focus { outline: 3px solid #1d4ed8; }
  .bar { display: inline-block; width: 60px; height: 8px; background: #fff; }
  #sibling:focus + .bar, #both:focus + .bar { background: #1d4ed8; }
  .seen { background: #ffd; }
</style></head><body><main>
  <button id="ring">Ring</button>
  <button id="nothing">Nothing</button>
  <button id="sibling">Sibling</button><span class="bar"></span>
  <button id="stays">Stays coloured</button>
  <button id="both">Stays coloured, with a bar</button><span class="bar"></span>
  <button id="last">Last</button>
</main><script>
  for (const id of ['stays', 'both'])
    document.getElementById(id).addEventListener('focus', (e) => e.target.classList.add('seen'));
</script></body></html>`;

describe('focus indicators of a keyboard walk', () => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await chromium.launch();
  });
  afterAll(async () => {
    await browser.close();
  });

  it('sees indicators in styles, beside the element, and after a style that changed for good', async () => {
    const page = await browser.newPage();
    await page.setContent(PAGE);
    let pictures = 0;
    const shoot = page.screenshot.bind(page);
    page.screenshot = ((options) => {
      pictures++;
      return shoot(options);
    }) as typeof page.screenshot;
    const walk = await keyboardWalk(page);
    const shown = Object.fromEntries(
      walk.stops.map((s) => [
        s.selector.replace(/^.*#/, ''),
        s.indicatorChecked && s.indicatorChanges.length > 0,
      ]),
    );
    expect(shown).toMatchObject({
      ring: true,
      nothing: false,
      sibling: true,
      // The colour stays when focus leaves, so it is not an indicator.
      stays: false,
      both: true,
    });
    expect(walk.completedCycle).toBe(true);
    // Two each for the four stops that styles do not settle, one for the last; none for the ring.
    expect(pictures).toBeLessThan(11);
    await page.close();
  });

  const framed = (inner: string) => `<!doctype html><html lang="en"><head><title>Frame</title></head><body>
    <button id="before">Before</button>
    <iframe id="demo" title="Demo" srcdoc="${inner.replaceAll('"', '&quot;')}"></iframe>
    <button id="after">After</button><button id="end">End</button></body></html>`;
  const ids = (walk: Awaited<ReturnType<typeof keyboardWalk>>) =>
    walk.stops.map((s) => s.selector.replace(/^.*#/, ''));

  it('walks through an embedded page with several controls', async () => {
    const page = await browser.newPage();
    await page.setContent(framed('<button>One</button><button>Two</button><button>Three</button>'));
    const walk = await keyboardWalk(page);
    expect(walk.trap).toBeNull();
    expect(ids(walk)).toEqual(['before', 'demo', 'after', 'end']);
    expect(walk.stops[1]?.indicatorChecked).toBe(false);
    await page.close();
  });

  it('still reports an embedded page that keeps focus', async () => {
    const page = await browser.newPage();
    await page.setContent(
      framed(
        '<button id="a">One</button><button id="b">Two</button><script>addEventListener("keydown", (e) => { if (e.key !== "Tab") return; e.preventDefault(); (document.activeElement.id === "a" ? b : a).focus(); })</script>',
      ),
    );
    const walk = await keyboardWalk(page);
    expect(walk.trap?.selectors.join()).toContain('demo');
    await page.close();
  });

  it('does not judge a stop whose focus the page took away meanwhile', async () => {
    const page = await browser.newPage();
    await page.setContent(`<!doctype html><html lang="en"><head><title>Taken</title></head><body>
      <button id="one">One</button><button id="two">Two</button><button id="three">Three</button>
      <div id="taker" tabindex="-1">Taker</div></body></html>`);
    // Focus moves as soon as the walk has read which element it is on.
    const evaluateHandle = page.evaluateHandle.bind(page);
    let reads = 0;
    page.evaluateHandle = (async (source: string) => {
      const handle = await evaluateHandle(source);
      if (source === 'document.activeElement' && ++reads === 2) {
        const evaluate = handle.evaluate.bind(handle);
        let calls = 0;
        handle.evaluate = (async (fn: never, arg: never) => {
          const value = await evaluate(fn, arg);
          if (++calls === 2) await page.evaluate('document.getElementById("taker").focus()');
          return value;
        }) as typeof handle.evaluate;
      }
      return handle;
    }) as typeof page.evaluateHandle;
    const walk = await keyboardWalk(page);
    const two = walk.stops.find((s) => s.selector.endsWith('#two'));
    expect(two).toBeDefined();
    expect(two?.indicatorChecked).toBe(false);
    await page.close();
  });
});
