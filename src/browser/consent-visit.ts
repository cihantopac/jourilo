// One extra visit that says yes to the cookie notice, to see whether measurement starts when it should: not before
// the answer, and really after it. The visit leaves no trace in the site's statistics: requests that would report a
// visitor are answered inside the browser and never sent.
import type { BrowserContext, Page, Request, Route } from 'playwright-core';

export interface TagService {
  name: string;
  /** The script (or container) of the service. */
  script: RegExp;
  /** The requests that report a visitor. */
  hit: RegExp;
  /** Counts visits without cookies or identifiers, so it may start before the answer. */
  anonymous?: true;
}

export const TAG_SERVICES: TagService[] = [
  {
    name: 'Google Analytics / Google Ads',
    script: /googletagmanager\.com\/gtag\/js|google-analytics\.com\/(analytics|ga)\.js/,
    hit: /(google-analytics|analytics\.google|googletagmanager)\.com\/((j|r)\/)?(g\/)?collect|google(adservices)?\.[a-z.]+\/(pagead|ccm)\/|doubleclick\.net\//,
  },
  { name: 'Google Tag Manager', script: /googletagmanager\.com\/gtm\.js/, hit: /^$/ },
  {
    name: 'Meta Pixel',
    script: /connect\.facebook\.net\/.*\/(fbevents|sdk)\.js/,
    hit: /facebook\.com\/(tr|privacy_sandbox)\b/,
  },
  {
    name: 'TikTok Pixel',
    script: /analytics\.tiktok\.com\/i18n\/pixel/,
    hit: /analytics\.tiktok\.com\/api\//,
  },
  { name: 'LinkedIn Insight', script: /snap\.licdn\.com\/li\.lms/, hit: /px\.ads\.linkedin\.com\// },
  { name: 'Microsoft Clarity', script: /clarity\.ms\/(tag|s)\//, hit: /clarity\.ms\/collect/ },
  {
    name: 'Hotjar',
    script: /static\.hotjar\.com|script\.hotjar\.com/,
    hit: /hotjar\.(com|io)\/api|wss?:.*hotjar/,
  },
  { name: 'Yandex Metrica', script: /mc\.yandex\.\w+\/metrika/, hit: /mc\.yandex\.\w+\/(watch|webvisor)/ },
  { name: 'Matomo', script: /\/(matomo|piwik)\.js/, hit: /\/(matomo|piwik)\.php/ },
  {
    name: 'Plausible',
    script: /plausible\.io\/js/,
    hit: /plausible\.io\/api\/event/,
    anonymous: true,
  },
  {
    name: 'Cloudflare Web Analytics',
    script: /static\.cloudflareinsights\.com\/beacon/,
    hit: /\/cdn-cgi\/rum\b/,
    anonymous: true,
  },
  {
    name: 'PostHog',
    script: /posthog\.com\/static/,
    hit: /posthog\.com\/(e|i|capture|batch|decide|flags)\b/,
  },
  { name: 'Mixpanel', script: /mxpnl\.com/, hit: /mixpanel\.com\/(track|engage)/ },
  { name: 'Amplitude', script: /cdn\.amplitude\.com/, hit: /amplitude\.com\/(2\/httpapi|batch|$)/ },
];

/** Reports to an address of its own that begin with the answer: measurement the site runs itself. */
export const OWN_MEASUREMENT = "The site's own measurement";

export interface TagActivity {
  name: string;
  anonymous?: true;
  loaded: boolean;
  /** The script answered with an error or not at all. */
  failed: boolean;
  hits: number;
}

export interface ConsentVisit {
  url: string;
  /** A notice that asks about cookies, and the button that agrees. */
  notice: { selector: string; accept: string | null } | null;
  before: TagActivity[];
  after: TagActivity[];
}

/** Words of a button that agrees to all of it; "necessary only" and "settings" are not among them. */
const ACCEPT =
  /^(?!.*\b(only|necessary|essential|reject|decline|settings|yalnız|sadece|zorunlu|reddet|ayar\w*|nur|notwendige|ablehnen|solo|necesarias|rechazar|refuser|rifiuta|rejeitar|weigeren|alleen)\b).*\b(accept|agree|allow|ok|okay|got it|yes|kabul|izin ver|onayl\w+|tamam|anladım|akzeptieren|zustimmen|einverstanden|erlauben|aceptar|acepto|permitir|accepter|accepte|autoriser|accetta|accetto|consenti|aceitar|aceito|accepteren|akkoord|toestaan)(?!\p{L})/iu;

export const isAccept = (name: string) => ACCEPT.test(name.toLocaleLowerCase('tr')) || ACCEPT.test(name);

/** In the page: the button names inside the smallest fixed, sticky or dialog box that speaks of cookies. */
const readNotice = () => {
  const cookie = /cookie|çerez|galletas|consent/iu;
  const seen = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  };
  const boxes = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter((el) => {
    const cs = getComputedStyle(el);
    const floats =
      cs.position === 'fixed' || cs.position === 'sticky' || el.getAttribute('role') === 'dialog';
    const t = el.innerText ?? '';
    return (
      floats &&
      seen(el) &&
      t.length < 3000 &&
      cookie.test(t) &&
      el.querySelector('button, [role="button"], a')
    );
  });
  const box = boxes.sort((a, b) => a.innerText.length - b.innerText.length)[0];
  if (!box) return null;
  const buttons = Array.from(box.querySelectorAll<HTMLElement>('button, [role="button"], a')).filter(seen);
  buttons.forEach((b, i) => {
    b.setAttribute('data-jourilo-consent', String(i));
  });
  return buttons.map((b) => (b.getAttribute('aria-label') || b.innerText || '').replace(/\s+/g, ' ').trim());
};

/** Answers the reporting requests in the browser and keeps count of scripts and reports. */
class TagWatch {
  private seen = new Map<string, TagActivity>();
  /** Paths the page posted to before the answer; the same ones later say nothing about measurement. */
  private usual = new Set<string>();
  answered = false;

  private of(name: string): TagActivity {
    const known = this.seen.get(name);
    if (known) return known;
    const anonymous = TAG_SERVICES.find((s) => s.name === name)?.anonymous;
    const fresh = { name, ...(anonymous ? { anonymous } : {}), loaded: false, failed: false, hits: 0 };
    this.seen.set(name, fresh);
    return fresh;
  }

  async attach(ctx: BrowserContext, page: Page): Promise<void> {
    // Later routes run first, so a known service is told before this one sees the request.
    await ctx.route('**/*', async (route: Route) => {
      const request = route.request();
      if (/^(GET|HEAD|OPTIONS)$/.test(request.method())) return route.fallback();
      const { origin, pathname } = new URL(request.url());
      if (!this.answered) this.usual.add(origin + pathname);
      else if (!this.usual.has(origin + pathname)) this.of(OWN_MEASUREMENT).hits++;
      // Nothing the visit does is written down anywhere, the answer included.
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    });
    await ctx.route(
      (url) => TAG_SERVICES.some((s) => s.hit.source !== '^$' && s.hit.test(url.href)),
      async (route: Route) => {
        const url = route.request().url();
        const service = TAG_SERVICES.find((s) => s.hit.test(url));
        if (service) this.of(service.name).hits++;
        await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
      },
    );
    const script = (r: Request) => TAG_SERVICES.find((s) => s.script.test(r.url()));
    page.on('requestfailed', (r) => {
      const s = script(r);
      if (s) this.of(s.name).failed = true;
    });
    page.on('response', (r) => {
      const s = script(r.request());
      if (!s) return;
      if (r.status() >= 400) this.of(s.name).failed = true;
      else this.of(s.name).loaded = true;
    });
  }

  snapshot(): TagActivity[] {
    return [...this.seen.values()].map((a) => ({ ...a }));
  }
}

/** How long a tag may take to load and report after the page, or after the answer. */
const SETTLE_MS = 4000;

export async function consentVisit(
  ctx: BrowserContext,
  url: string,
  opts: { timeoutMs: number; settleMs?: number },
): Promise<ConsentVisit> {
  const page = await ctx.newPage();
  const watch = new TagWatch();
  const settle = opts.settleMs ?? SETTLE_MS;
  try {
    await watch.attach(ctx, page);
    await page.goto(url, { waitUntil: 'load', timeout: opts.timeoutMs });
    await page.waitForTimeout(settle);
    const before = watch.snapshot();
    const names = (await page.evaluate(`(${String(readNotice)})()`)) as string[] | null;
    if (!names) return { url, notice: null, before, after: before };
    const index = names.findIndex(isAccept);
    const selector = `[data-jourilo-consent="${Math.max(0, index)}"]`;
    if (index < 0) return { url, notice: { selector, accept: null }, before, after: before };
    watch.answered = true;
    await page.locator(selector).click({ timeout: 5000 });
    await page.waitForTimeout(settle);
    let after = watch.snapshot();
    if (!after.some((a) => a.loaded || a.hits > 0)) {
      // Some sites start measuring with the next page.
      await page.reload({ waitUntil: 'load', timeout: opts.timeoutMs });
      await page.waitForTimeout(settle);
      after = watch.snapshot();
    }
    return { url, notice: { selector, accept: names[index] ?? null }, before, after };
  } finally {
    await page.close().catch(() => undefined);
  }
}
