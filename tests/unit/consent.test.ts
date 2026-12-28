import { describe, expect, it } from 'vitest';
import { consentFindings } from '../../src/audit/rules/measurement.js';
import {
  type ConsentVisit,
  isAccept,
  OWN_MEASUREMENT,
  TAG_SERVICES,
} from '../../src/browser/consent-visit.js';

const visit = (over: Partial<ConsentVisit>): ConsentVisit => ({
  url: 'https://shop.example/',
  notice: { selector: '#ok', accept: 'Accept all' },
  before: [],
  after: [],
  ...over,
});
const tag = (loaded: boolean, hits: number, failed = false) => ({ name: 'Matomo', loaded, hits, failed });
const rules = (v: ConsentVisit) => consentFindings(v, 'desktop').map((f) => f.ruleId);

describe('the button that agrees', () => {
  it('is told from the ones that refuse or ask for more', () => {
    for (const yes of [
      'Accept all',
      'Allow measurement',
      'Got it',
      'Kabul et',
      'Tümünü kabul et',
      'Ölçüme izin ver',
      'KABUL ET',
      'Alle akzeptieren',
      'Tout accepter',
      'Aceptar todo',
      'Accetta tutti',
      'Aceitar todos',
      'Alles accepteren',
    ])
      expect(isAccept(yes), yes).toBe(true);
    for (const no of [
      'Essential only',
      'Accept only necessary',
      'Reject all',
      'Cookie settings',
      'Yalnız zorunlu olanlar',
      'Sadece zorunluları kabul et',
      'Reddet',
      'Çerez ayarları',
      'Nur notwendige akzeptieren',
      'Privacy policy',
      'Book now',
    ])
      expect(isAccept(no), no).toBe(false);
  });
});

describe('measurement around consent', () => {
  it('is quiet when a tag starts after the answer and reports', () => {
    expect(rules(visit({ after: [tag(true, 1)] }))).toEqual([]);
  });
  it('finds a report sent before the answer, but not a script that only waits', () => {
    expect(rules(visit({ before: [tag(true, 1)], after: [tag(true, 2)] }))).toEqual([
      'jourilo/tracking-before-consent',
    ]);
    expect(rules(visit({ before: [tag(true, 0)], after: [tag(true, 1)] }))).toEqual([]);
  });
  it('finds a tag that fails, that reports nothing, and none at all', () => {
    expect(rules(visit({ after: [tag(false, 0, true)] }))).toEqual(['jourilo/tracking-failed']);
    expect(rules(visit({ after: [tag(true, 0)] }))).toEqual(['jourilo/tracking-silent']);
    expect(rules(visit({}))).toEqual(['jourilo/tracking-not-started']);
  });
  it('accepts measurement the site runs itself, and counting without cookies at any time', () => {
    const own = { name: OWN_MEASUREMENT, loaded: false, hits: 2, failed: false };
    expect(rules(visit({ after: [own] }))).toEqual([]);
    const anonymous = { ...tag(true, 1), name: 'Cloudflare Web Analytics', anonymous: true as const };
    expect(rules(visit({ before: [anonymous], after: [anonymous, own] }))).toEqual([]);
    expect(rules(visit({ before: [anonymous], after: [anonymous] }))).toEqual([
      'jourilo/tracking-not-started',
    ]);
  });
  it('claims nothing about consent without a notice to answer', () => {
    expect(rules(visit({ notice: null, before: [tag(true, 1)], after: [tag(true, 1)] }))).toEqual([]);
    expect(rules(visit({ notice: { selector: 'x', accept: null }, before: [tag(true, 1)] }))).toEqual([]);
  });
});

describe('the services', () => {
  const hit = (url: string) => TAG_SERVICES.find((s) => s.hit.test(url))?.name;
  it('knows a report from a script', () => {
    expect(hit('https://region1.google-analytics.com/g/collect?v=2&tid=G-1')).toMatch(/Google/);
    expect(hit('https://www.facebook.com/tr/?id=1&ev=PageView')).toBe('Meta Pixel');
    expect(hit('https://www.facebook.com/shop')).toBeUndefined();
    expect(hit('https://www.googletagmanager.com/gtag/js?id=G-1')).toBeUndefined();
    expect(hit('https://www.googletagmanager.com/gtm.js?id=GTM-1')).toBeUndefined();
    expect(hit('https://stats.example/matomo.php?idsite=1')).toBe('Matomo');
  });
});
