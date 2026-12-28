// When a page has settled. Playwright's "network idle" never comes on a page that keeps a request open (a tracking
// call nobody answers, a long poll) or asks again and again; waiting it out costs five seconds on every page. The
// first such page is waited for in full, and what was still going on then is remembered for the run: later pages do
// not wait for the same endpoints again. Anything else, a slow call that brings content included, is waited for.
import type { Page, Request } from 'playwright-core';

/** How long a page may take to go idle after load. */
export const IDLE_CAP_MS = 5000;
/** Quiet for this long counts as idle (Playwright's own measure). */
const QUIET_MS = 500;
const TICK_MS = 50;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Never remembered: a page is not done while these are on their way. */
const CONTENT = new Set(['document', 'stylesheet', 'script', 'image', 'font']);

/** Endpoints (origin and path) that kept an earlier page of this run busy to the end of its wait. */
export type Restless = Set<string>;

const endpointOf = (url: string): string => {
  try {
    const u = new URL(url);
    return u.origin + u.pathname;
  } catch {
    return url;
  }
};

export interface Traffic {
  /** Requests on their way that are not known to be restless. */
  waitingFor(restless: Restless): number;
  /** When something other than a restless endpoint last started or ended. */
  lastChange(restless: Restless): number;
  /** Endpoints still open, or asked again, since `since`. */
  busySince(since: number): string[];
}

/** Call before the navigation: a request that started earlier is not seen. */
export function watchTraffic(page: Page, now: () => number = Date.now): Traffic {
  const open = new Map<Request, string>();
  const changed = new Map<string, number>();
  const starts: { at: number; key: string }[] = [];
  page.on('request', (r) => {
    const key = endpointOf(r.url());
    open.set(r, key);
    changed.set(key, now());
    if (!CONTENT.has(r.resourceType())) starts.push({ at: now(), key });
  });
  const ended = (r: Request) => {
    const key = open.get(r);
    if (key !== undefined) changed.set(key, now());
    open.delete(r);
  };
  page.on('requestfinished', ended);
  page.on('requestfailed', ended);
  return {
    waitingFor: (restless) => [...open.values()].filter((key) => !restless.has(key)).length,
    lastChange: (restless) =>
      Math.max(0, ...[...changed].flatMap(([key, at]) => (restless.has(key) ? [] : [at]))),
    busySince: (since) => {
      const again = new Map<string, number>();
      for (const s of starts) if (s.at >= since) again.set(s.key, (again.get(s.key) ?? 0) + 1);
      return [
        ...new Set([
          ...[...open].filter(([r]) => !CONTENT.has(r.resourceType())).map(([, key]) => key),
          ...[...again].filter(([, n]) => n > 1).map(([key]) => key),
        ]),
      ];
    },
  };
}

/** Resolves true when only restless endpoints are left and nothing else has moved for a moment. */
async function quietBut(
  traffic: Traffic,
  restless: Restless,
  capMs: number,
  stop: () => boolean,
): Promise<boolean> {
  const from = Date.now();
  while (Date.now() - from < capMs && !stop()) {
    const since = Math.max(from, traffic.lastChange(restless));
    if (traffic.waitingFor(restless) === 0 && Date.now() - since >= QUIET_MS) return true;
    await sleep(TICK_MS);
  }
  return false;
}

/** Whether the network went idle. False also when the wait ended early because only restless endpoints were left. */
export async function waitForIdle(
  page: Page,
  timeoutMs: number,
  traffic?: Traffic,
  restless?: Restless,
): Promise<boolean> {
  const cap = Math.min(timeoutMs, IDLE_CAP_MS);
  const from = Date.now();
  let over = false;
  const idle = page
    .waitForLoadState('networkidle', { timeout: cap })
    .then(() => true)
    .catch(() => false)
    .finally(() => {
      over = true;
    });
  if (!traffic || !restless) return idle;
  // Learned on every page that ran to the end of its wait: another page may have another caller.
  const learn = (done: boolean) => {
    if (!done) for (const key of traffic.busySince(from)) restless.add(key);
    return done;
  };
  if (restless.size > 0) {
    const quiet = quietBut(traffic, restless, cap, () => over);
    const first = await Promise.race([idle.then((v) => ({ idle: v })), quiet.then((v) => ({ quiet: v }))]);
    if ('idle' in first) return learn(first.idle);
    return first.quiet ? false : learn(await idle);
  }
  return learn(await idle);
}
