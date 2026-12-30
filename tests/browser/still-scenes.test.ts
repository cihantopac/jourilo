import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { holdSlowScenes } from '../../src/browser/still-scenes.js';

// A scene that is cleared to another colour in every frame and follows the size of the window.
const SCENE = `<!doctype html><html lang="en"><title>Scene</title><body style="margin:0"><canvas id="c"></canvas><script>
  const c = document.getElementById('c'), gl = c.getContext('webgl');
  const fit = () => { c.width = innerWidth; c.height = innerHeight; };
  addEventListener('resize', fit); fit();
  let n = 0;
  const draw = () => { n++; gl.clearColor(1, (n % 50) / 100, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); requestAnimationFrame(draw); };
  draw();
</script></body></html>`;
const ALWAYS = 1;

describe('a WebGL scene that is slow to draw', () => {
  let browser: Browser;
  let page: Page;
  beforeAll(async () => {
    browser = await chromium.launch();
    page = await browser.newPage({ viewport: { width: 400, height: 300 } });
    await page.setContent(SCENE);
    await page.waitForTimeout(200);
  });
  afterAll(async () => {
    await browser?.close();
  });
  const isPainted = async () => {
    const picture = (await page.screenshot()).toString('base64');
    return page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const copy = document.createElement('canvas');
      const pen = copy.getContext('2d')!;
      pen.drawImage(image, 0, 0);
      return pen.getImageData(100, 100, 1, 1).data[0]! > 200;
    }, picture);
  };

  it('is left alone when the page is fast enough', async () => {
    expect(await holdSlowScenes(page, 60_000)).toBeNull();
  });

  it('stops moving and keeps its picture, also after a change of size', async () => {
    const wasHeld = await holdSlowScenes(page, ALWAYS);
    await page.waitForTimeout(200);
    expect(await wasHeld?.()).toBe(true);
    expect(await isPainted()).toBe(true);
    expect((await page.screenshot()).equals(await page.screenshot())).toBe(true);
    await page.setViewportSize({ width: 500, height: 420 });
    await page.waitForTimeout(200);
    expect(await isPainted()).toBe(true);
    expect((await page.screenshot()).equals(await page.screenshot())).toBe(true);
  });

  it('does nothing on a page without a canvas', async () => {
    const plain = await browser.newPage();
    await plain.setContent('<h1>Plain</h1>');
    expect(await holdSlowScenes(plain, ALWAYS)).toBeNull();
    await plain.close();
  });
});
