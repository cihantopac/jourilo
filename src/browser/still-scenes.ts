// A WebGL scene that is redrawn all the time can take seconds per frame on a machine without a graphics card, and every
// step of a capture waits for frames. Once such a page has settled, its scenes are held on their last picture: the draw
// calls are left out, so the pixels, the layout and what lies under the pointer stay as they were. A canvas that gets
// another size loses its picture, so it may draw again for a moment.
import type { JSHandle, Page } from 'playwright-core';
import { inpageSource } from './own-activity.js';

/** Three frames that take longer than this together (below 10 a second) make a page slow. */
const SLOW_FRAMES_MS = 300;

const FRAME_TIME = `new Promise((done) => {
  if (!document.querySelector('canvas')) return done(0);
  const start = performance.now();
  setTimeout(() => done(performance.now() - start), 3000);
  let left = 3;
  const next = () => (left-- > 0 ? requestAnimationFrame(next) : done(performance.now() - start));
  next();
})`;

// document.timeline.currentTime is the same throughout one frame.
const HOLD = `(() => {
  const FRAMES_PER_SIZE = 2;
  const state = { held: 0 };
  const drawn = new WeakMap();
  const mayDraw = (gl) => {
    const size = gl.canvas.width + 'x' + gl.canvas.height;
    const now = document.timeline.currentTime;
    let scene = drawn.get(gl);
    if (!scene || scene.size !== size) drawn.set(gl, (scene = { size, frames: 0, at: null }));
    if (scene.at === now) return true;
    if (scene.frames >= FRAMES_PER_SIZE) return false;
    scene.frames++;
    scene.at = now;
    return true;
  };
  const DRAWS = ['clear', 'clearBufferfv', 'clearBufferiv', 'clearBufferuiv', 'clearBufferfi', 'drawArrays',
    'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'blitFramebuffer'];
  for (const type of [self.WebGLRenderingContext, self.WebGL2RenderingContext]) {
    if (!type) continue;
    for (const name of DRAWS) {
      const draw = type.prototype[name];
      if (typeof draw !== 'function') continue;
      type.prototype[name] = function (...args) {
        if (mayDraw(this)) return draw.apply(this, args);
        state.held++;
      };
    }
  }
  return state;
})()`;

/**
 * Holds the page's WebGL scenes when it draws slowly. The returned function tells whether any drawing was left out;
 * null when the page is fast enough to be left alone.
 */
export async function holdSlowScenes(
  page: Page,
  slowFramesMs = SLOW_FRAMES_MS,
): Promise<(() => Promise<boolean>) | null> {
  const frameTime = (await page.evaluate(FRAME_TIME).catch(() => 0)) as number;
  if (frameTime === 0 || frameTime < slowFramesMs) return null;
  const source = inpageSource('still-scenes', HOLD);
  // A widget check may load the page again.
  await page.addInitScript(source).catch(() => undefined);
  const state = (await page.evaluateHandle(source).catch(() => null)) as JSHandle<{ held: number }> | null;
  return async () => (await state?.evaluate(({ held }) => held > 0).catch(() => false)) ?? false;
}
