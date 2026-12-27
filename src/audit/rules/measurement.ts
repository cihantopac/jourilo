// Does measurement start when it should? Read from the visit that says yes to the cookie notice (consent-visit.ts).
import type { ConsentVisit, TagActivity } from '../../browser/consent-visit.js';
import type { Evidence, Finding } from '../../core/types.js';
import { makeFinding } from '../finding.js';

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

  const early = visit.before.filter((t) => t.hits > 0);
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
  const running = active(visit.after);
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
        description: `After "${visit.notice.accept}" and one reload, none of the measurement services Jourilo knows was seen. The site may use one it does not know, or measure on its server.`,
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
