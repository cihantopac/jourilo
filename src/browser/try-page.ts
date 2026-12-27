// Uses a page the way a visitor does: presses its buttons and its search, and looks whether anything happens. The
// caller installs the read-only request guard first, so nothing that changes data is sent; controls that delete, pay or
// submit are not pressed at all. A control is called dead only when two presses, on two fresh loads, changed nothing:
// no markup, address, focus, scroll position, request, window or pixel.
import type { Locator, Page } from 'playwright-core';
import type { Rect } from '../core/types.js';
import { classifyAction } from '../journeys/safety.js';
import { asJourilo } from './own-activity.js';

export interface TriedControl {
  selector: string;
  name: string;
  markup: string;
  rect: Rect;
}

export interface TrySearch {
  selector: string;
  word: string;
  outcome: 'found' | 'nothing-found' | 'no-reaction' | 'error' | 'not-tried';
  status?: number;
}

export interface TryResult {
  url: string;
  pressed: number;
  dead: TriedControl[];
  covered: (TriedControl & { by: string })[];
  search: TrySearch | null;
}

/** At most this many controls are pressed per page. */
export const TRY_CAP = 12;
const REACT_MS = 700;

/** In the page: buttons and links without an address that a visitor would press, one of each name. */
const readControls = (cap: number) => {
  const box = (el: Element) => el.getBoundingClientRect();
  const seen = (el: Element) => {
    const r = box(el);
    const cs = getComputedStyle(el);
    return r.width >= 20 && r.height >= 16 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0.1;
  };
  const cookie = /cookie|çerez|galletas|consent/iu;
  const inNotice = (el: Element) => {
    for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) {
      const floats = /fixed|sticky/.test(getComputedStyle(e).position) || e.getAttribute('role') === 'dialog';
      if (floats && e.innerText.length < 1500 && cookie.test(e.innerText)) return true;
    }
    return false;
  };
  const pathOf = (el: Element) => {
    if (el.id && document.querySelectorAll(`#${CSS.escape(el.id)}`).length === 1)
      return `#${CSS.escape(el.id)}`;
    const parts: string[] = [];
    for (let e: Element | null = el; e && e !== document.body && parts.length < 8; e = e.parentElement) {
      const same = e.parentElement
        ? Array.from(e.parentElement.children).filter((c) => c.tagName === (e as Element).tagName)
        : [];
      parts.unshift(
        e.tagName.toLowerCase() + (same.length > 1 ? `:nth-of-type(${same.indexOf(e) + 1})` : ''),
      );
    }
    return `body ${parts.length < 8 ? '> ' : ''}${parts.join(' > ')}`;
  };
  const names = new Set<string>();
  const out: TriedControl[] = [];
  const all = document.querySelectorAll<HTMLElement>(
    'button, [role="button"], a[href="#"], a[href=""], a[href^="javascript:"]',
  );
  for (const el of all) {
    if (out.length >= cap) break;
    if (!seen(el) || el.closest('[inert], [aria-hidden="true"]') || inNotice(el)) continue;
    if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') continue;
    // The chosen tab, theme or size: pressing it again rightly changes nothing.
    if (['aria-pressed', 'aria-selected', 'aria-checked'].some((a) => el.getAttribute(a) === 'true'))
      continue;
    if (el.hasAttribute('aria-current')) continue;
    if (el instanceof HTMLButtonElement && el.form && el.type !== 'button') continue;
    const name = (el.getAttribute('aria-label') || el.innerText || el.title || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!name || names.has(name)) continue;
    // "Cookie settings" opens the notice, which a first visit shows already.
    if (cookie.test(name) || cookie.test((el.cloneNode(false) as Element).outerHTML)) continue;
    names.add(name);
    const r = box(el);
    out.push({
      selector: pathOf(el),
      name: name.slice(0, 80),
      markup: (el.cloneNode(false) as Element).outerHTML.slice(0, 200),
      rect: {
        x: Math.round(r.left + scrollX),
        y: Math.round(r.top + scrollY),
        width: Math.round(r.width),
        height: Math.round(r.height),
      },
    });
  }
  return out;
};

/** In the page: starts counting what changes. */
const startWatching = () => {
  const w = window as unknown as { __tried?: { n: number; stop(): void } };
  w.__tried?.stop();
  const state = { n: 0, stop: () => undefined as void };
  const bump = () => {
    state.n++;
  };
  const watcher = new MutationObserver(bump);
  watcher.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  const events = [
    'scroll',
    'focusin',
    'hashchange',
    'popstate',
    'play',
    'copy',
    'beforeprint',
    'fullscreenchange',
  ];
  for (const e of events) window.addEventListener(e, bump, { capture: true });
  state.stop = () => {
    watcher.disconnect();
    for (const e of events) window.removeEventListener(e, bump, { capture: true });
  };
  w.__tried = state;
};
/**
 * In the page: where the pointer reaches the control, as an offset in it, else what lies on top at its middle. Cards that
 * overlap like a fan cover each other's middle and are still pressed at the edge that shows.
 */
const reachable = (el: Element) => {
  const r = el.getBoundingClientRect();
  const at = (fx: number, fy: number) => {
    const x = r.left + r.width * fx;
    const y = r.top + r.height * fy;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
    let hit = document.elementFromPoint(x, y);
    while (hit?.shadowRoot) {
      const inner = hit.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === hit) break;
      hit = inner;
    }
    return hit;
  };
  const steps = [0.5, 0.1, 0.9, 0.3, 0.7];
  for (const fy of steps)
    for (const fx of steps) {
      const hit = at(fx, fy);
      if (hit && (el === hit || el.contains(hit))) return { x: r.width * fx, y: r.height * fy };
    }
  const top = at(0.5, 0.5);
  if (!top) return null;
  let notice = false;
  for (let e: Element | null = top; e && e !== document.body; e = e.parentElement) {
    const text = (e as HTMLElement).innerText ?? '';
    if (/fixed|sticky/.test(getComputedStyle(e).position) && /cookie|çerez|galletas|consent/iu.test(text))
      notice = true;
  }
  return { by: (top.cloneNode(false) as Element).outerHTML.slice(0, 160), notice };
};
const readChanges = '(window.__tried ? window.__tried.n : -1)';

const shot = (page: Page) =>
  asJourilo(page, () =>
    page.screenshot({ animations: 'disabled', caret: 'hide', timeout: 5000 }).catch(() => null),
  );

type Press = { result: 'reacted' | 'dead' | 'unclear' } | { result: 'covered'; by: string };

async function press(page: Page, control: Locator): Promise<Press> {
  let signals = 0;
  const signal = () => {
    signals++;
  };
  const events = ['request', 'popup', 'download', 'dialog', 'framenavigated'] as const;
  const onDialog = (d: { dismiss(): Promise<void> }) => void d.dismiss().catch(() => undefined);
  try {
    await control.scrollIntoViewIfNeeded({ timeout: 2000 });
    await page.waitForTimeout(250);
    const spot = await control.evaluate(reachable);
    if (!spot) return { result: 'unclear' };
    // A cookie notice lies over the page only until it is answered.
    if ('by' in spot) return spot.notice ? { result: 'unclear' } : { result: 'covered', by: spot.by! };
    const position = { x: spot.x!, y: spot.y! };
    await page.evaluate(`(${String(startWatching)})()`);
    // The pointer rests on the control first, so hover styles are part of the picture before the press. A tab that
    // opens under the pointer has answered already, and a page that changes by itself (a ticker, a video) cannot be
    // read this way: neither is called dead.
    await control.hover({ position, timeout: 2500 });
    await page.waitForTimeout(REACT_MS);
    if ((await page.evaluate(readChanges)) !== 0) return { result: 'unclear' };
    const before = await shot(page);
    await page.evaluate(`(${String(startWatching)})()`);
    for (const e of events) page.on(e as 'request', signal);
    page.on('dialog', onDialog);
    await control.click({ position, timeout: 2500, noWaitAfter: true });
    await page.waitForTimeout(REACT_MS);
    const changes = (await page.evaluate(readChanges).catch(() => 1)) as number;
    // Focus lands on the control itself; that alone is not an answer.
    if (signals > 0 || changes > 1 || changes < 0) return { result: 'reacted' };
    const after = await shot(page);
    if (!before || !after) return { result: 'unclear' };
    return { result: before.equals(after) ? 'dead' : 'reacted' };
  } catch {
    return { result: 'unclear' };
  } finally {
    for (const e of events) page.off(e as 'request', signal);
    page.off('dialog', onDialog);
  }
}

/** Words that a site finds in itself: from its own headings and links, longest first. */
export function searchWord(texts: readonly string[], brand: string): string | null {
  const skip = new Set(brand.toLocaleLowerCase('tr').match(/\p{L}+/gu) ?? []);
  const words = texts.flatMap((t) => t.match(/\p{L}{5,14}/gu) ?? []);
  const fit = words.filter((w) => !skip.has(w.toLocaleLowerCase('tr')));
  return fit.sort((a, b) => b.length - a.length)[0] ?? null;
}

const NOTHING_FOUND =
  /\b(no (results?|matches|products)|nothing (was )?found|0 results?)\b|sonuç (yok|bulunamadı)|bulunamadı|eşleşen .*yok|keine (ergebnisse|treffer)|nichts gefunden|sin resultados|aucun résultat|nessun risultato|nenhum resultado|geen resultaten/iu;

async function trySearch(
  page: Page,
  field: { selector: string; word: string },
  load: () => Promise<void>,
): Promise<TrySearch> {
  const out: TrySearch = { ...field, outcome: 'not-tried' };
  await load();
  const input = page.locator(field.selector).first();
  if (!(await input.isVisible().catch(() => false))) return out;
  let status: number | undefined;
  page.on('response', (r) => {
    if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) status = r.status();
  });
  const url = page.url();
  const words = async () => (await page.evaluate('document.body.innerText').catch(() => '')) as string;
  await input.fill(field.word, { timeout: 2500 });
  await page.waitForTimeout(1200);
  const typed = await words();
  await input.press('Enter', { timeout: 2500, noWaitAfter: true });
  await page.waitForTimeout(3000);
  const answer = await words();
  if (status !== undefined) out.status = status;
  if (status !== undefined && status >= 400) out.outcome = 'error';
  else if (NOTHING_FOUND.test(answer)) out.outcome = 'nothing-found';
  else if (page.url() === url && answer === typed && !NOTHING_FOUND.test(typed)) {
    // Results may have come while typing; then the page differs from the one without a word.
    await load();
    out.outcome = (await words()) === answer ? 'no-reaction' : 'found';
  } else out.outcome = 'found';
  return out;
}

export async function tryPage(
  page: Page,
  url: string,
  opts: { timeoutMs: number; search: { selector: string; word: string } | null; cap?: number },
): Promise<TryResult> {
  // Scripts attach their handlers after the page has loaded.
  const load = async (settleMs = 1500) => {
    await page.goto(url, { waitUntil: 'load', timeout: opts.timeoutMs });
    await page.waitForTimeout(settleMs);
  };
  const result: TryResult = { url, pressed: 0, dead: [], covered: [], search: null };
  await load();
  const controls = (
    (await page.evaluate(`(${String(readControls)})(${(opts.cap ?? TRY_CAP) * 2})`)) as TriedControl[]
  )
    .filter((c) => !classifyAction(c.name, c.markup))
    .slice(0, opts.cap ?? TRY_CAP);
  let fresh = true;
  for (const c of controls) {
    if (!fresh) await load();
    const first = await press(page, page.locator(c.selector).first());
    fresh = first.result === 'dead';
    if (first.result === 'unclear') continue;
    result.pressed++;
    if (first.result === 'reacted') continue;
    // The second look gives a slow page more time before anything is held against it.
    await load(4000);
    const second = await press(page, page.locator(c.selector).first());
    fresh = false;
    if (first.result === 'dead' && second.result === 'dead') result.dead.push(c);
    if (first.result === 'covered' && second.result === 'covered')
      result.covered.push({ ...c, by: second.by });
  }
  if (opts.search) result.search = await trySearch(page, opts.search, load).catch(() => null);
  return result;
}
