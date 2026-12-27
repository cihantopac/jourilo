// Does measurement start when it should? Read from the visit that says yes to the cookie notice (consent-visit.ts).
import type { ConsentVisit, TagActivity } from '../../browser/consent-visit.js';
import type { TriedControl, TryResult } from '../../browser/try-page.js';
import { excerpt } from '../../core/redact.js';
import type { Evidence, Finding } from '../../core/types.js';
import { makeFinding } from '../finding.js';
import { nielsen } from '../standards.js';

const active = (tags: TagActivity[]) => tags.filter((t) => t.loaded || t.hits > 0);
const list = (tags: TagActivity[]) => tags.map((t) => t.name).join(', ');

export function consentFindings(visit: ConsentVisit, viewport: string): Finding[] {
  const out: Finding[] = [];
  const base = { category: 'reliability', url: visit.url, viewport, provenance: 'observed' } as const;
  const tagEvidence = (tags: TagActivity[]): Evidence[] =>
    tags.map((t) => ({
      type: 'network' as const,
      snippet: `${t.name}: script ${t.loaded ? 'loaded' : t.failed ? 'failed' : 'not seen'}, ${t.hits} report(s)`,
    }));

  const early = visit.before.filter((t) => t.hits > 0 && !t.anonymous);
  if (visit.notice?.accept && early.length) {
    out.push(
      makeFinding({
        ...base,
        ruleId: 'jourilo/tracking-before-consent',
        title: 'Visitors are measured before they answer the cookie notice',
        kind: 'defect',
        severity: 'moderate',
        confidence: 'high',
        description: `The page asks for consent ("${visit.notice.accept}"), but ${list(early)} reported the visit before any answer was given.`,
        impact: 'The question has no effect: whoever says no has been measured already.',
        recommendation:
          'Load measurement tags only after the answer, or start them in a mode that sends nothing until then.',
        standards: [],
        evidence: tagEvidence(early),
        occurrences: early.length,
        reproduction: [
          `Open ${visit.url} in a new private window with the network panel open.`,
          `Do not answer the notice, and look for requests of ${list(early)}.`,
        ],
      }),
    );
  }

  const failed = visit.after.filter((t) => t.failed && !t.loaded);
  if (failed.length) {
    out.push(
      makeFinding({
        ...base,
        ruleId: 'jourilo/tracking-failed',
        title: 'A measurement tag does not load',
        kind: 'defect',
        severity: 'moderate',
        confidence: 'high',
        description: `The page asks for ${list(failed)}, but the script failed to load${visit.notice?.accept ? ', also after consent' : ''}.`,
        impact: 'Visits, sales and the result of advertising are not counted, and nobody notices.',
        recommendation: 'Correct the address or identifier of the tag, or remove it if it is no longer used.',
        standards: [],
        evidence: tagEvidence(failed),
        occurrences: failed.length,
        reproduction: [`Open ${visit.url}, accept the notice, and look for the failed script.`],
      }),
    );
  }

  if (!visit.notice?.accept) return out;
  const running = active(visit.after).filter((t) => !t.anonymous);
  // A container reports through other tags; on its own it says nothing.
  const silent = running.filter((t) => t.hits === 0 && t.name !== 'Google Tag Manager');
  if (!running.length && !failed.length) {
    out.push(
      makeFinding({
        ...base,
        ruleId: 'jourilo/tracking-not-started',
        title: 'Needs manual review: nothing seems to be measured after consent',
        kind: 'needs-review',
        severity: 'minor',
        confidence: 'low',
        description: `After "${visit.notice.accept}" and one reload, no measurement service was seen and the page sent no new report of its own. The site may measure on its server.`,
        impact: 'If a tag should be here, every visit since it stopped is missing from the statistics.',
        recommendation: 'Accept the notice yourself and check that your statistics show the visit.',
        standards: [],
        evidence: [{ type: 'element', selector: visit.notice.selector, snippet: visit.notice.accept }],
        occurrences: 1,
      }),
    );
  } else if (silent.length && !running.some((t) => t.hits > 0)) {
    out.push(
      makeFinding({
        ...base,
        ruleId: 'jourilo/tracking-silent',
        title: 'A measurement tag loads but reports nothing',
        kind: 'needs-review',
        severity: 'moderate',
        confidence: 'medium',
        description: `${list(silent)} loaded after consent, but sent no report in the seconds that followed.`,
        impact: 'A tag that loads looks right in every checklist, while the statistics stay empty.',
        recommendation:
          'Check the identifier of the tag and that consent is passed on to it (for Google: consent mode "granted").',
        standards: [],
        evidence: tagEvidence(silent),
        occurrences: silent.length,
      }),
    );
  }
  return out;
}

const element = (c: TriedControl, note?: string, file?: string): Evidence => ({
  type: 'element',
  selector: c.selector,
  rect: c.rect,
  snippet: excerpt(`${c.markup.replace(/<\/\w+>$/, '')}${c.name}`, 240),
  ...(note ? { note } : {}),
  ...(file ? { file } : {}),
});

/** What pressing the buttons and using the search of a page showed (try-page.ts). */
export function tryFindings(tried: TryResult, viewport: string, screenshot?: string): Finding[] {
  const out: Finding[] = [];
  const base = { category: 'usability', url: tried.url, viewport, provenance: 'observed' } as const;
  if (tried.dead.length) {
    out.push(
      makeFinding({
        ...base,
        ruleId: 'jourilo/control-does-nothing',
        title: 'A button does nothing when it is pressed',
        kind: 'defect',
        severity: 'moderate',
        confidence: 'medium',
        description: `${tried.dead.length} of ${tried.pressed} pressed control(s) changed nothing: ${tried.dead
          .slice(0, 5)
          .map((c) => `"${c.name}"`)
          .join(
            ', ',
          )}. Each was pressed on two fresh loads; no markup, address, focus, scroll position, request, window or pixel changed.`,
        impact: 'Visitors press, wait, press again and conclude that the site is broken.',
        recommendation:
          'Connect the control to its action, or remove it. If the action is not available yet, disable it and say why.',
        standards: [nielsen(1)],
        evidence: tried.dead.slice(0, 10).map((c) => element(c, undefined, screenshot)),
        occurrences: tried.dead.length,
        reproduction: [
          `Open ${tried.url} at the ${viewport} viewport and wait until it has loaded.`,
          `Press "${tried.dead[0]!.name}".`,
        ],
      }),
    );
  }
  if (tried.covered.length) {
    out.push(
      makeFinding({
        ...base,
        ruleId: 'jourilo/control-covered',
        title: 'A button cannot be pressed because something lies over it',
        kind: 'defect',
        severity: 'serious',
        confidence: 'high',
        description: `${tried.covered.length} control(s) are visible, but the pointer reaches another element: ${tried.covered
          .slice(0, 5)
          .map((c) => `"${c.name}" under ${c.by}`)
          .join('; ')}.`,
        impact: 'The press goes to the element on top, so the button never answers.',
        recommendation:
          'Move or close the element on top, or let the pointer pass through it (pointer-events: none).',
        standards: [nielsen(1)],
        evidence: tried.covered.slice(0, 10).map((c) => element(c, `Covered by ${c.by}`, screenshot)),
        occurrences: tried.covered.length,
        reproduction: [
          `Open ${tried.url} at the ${viewport} viewport and press "${tried.covered[0]!.name}".`,
        ],
      }),
    );
  }
  const s = tried.search;
  if (s && s.outcome !== 'found' && s.outcome !== 'not-tried') {
    const text = {
      error: ['The search ends in an error page', `answered with status ${s.status}`, 'defect', 'serious'],
      'no-reaction': ['The search does nothing', 'changed nothing on the page', 'defect', 'serious'],
      'nothing-found': [
        'Needs manual review: the search does not find a word of the site itself',
        'found nothing, although the word stands on the page',
        'needs-review',
        'moderate',
      ],
    } as const;
    const [title, what, kind, severity] = text[s.outcome];
    out.push(
      makeFinding({
        ...base,
        ruleId: `jourilo/search-${s.outcome}`,
        title,
        kind,
        severity,
        confidence: s.outcome === 'nothing-found' ? 'low' : 'medium',
        description: `A search for "${s.word}", a word taken from the page, ${what}.`,
        impact: 'People who search know what they want; without an answer they leave.',
        recommendation: 'Search for a word that is on your site and follow what happens to the request.',
        standards: [nielsen(1)],
        evidence: [
          {
            type: 'element',
            selector: s.selector,
            snippet: s.word,
            ...(screenshot ? { file: screenshot } : {}),
          },
        ],
        occurrences: 1,
        reproduction: [`Open ${tried.url}, type "${s.word}" into the search and press Enter.`],
      }),
    );
  }
  return out;
}
