// Accessibility rules: axe-core results mapped to findings, plus Jourilo's own measured checks for things axe
// does not cover from a static DOM scan (keyboard focus behavior, real tab order, input purpose).
import type { AxeNode, PageObservation } from '../../browser/capture.js';
import type { ForeignText } from '../../core/language.js';
import { excerpt } from '../../core/redact.js';
import type { Evidence, Finding, Rect, Severity } from '../../core/types.js';
import { makeFinding } from '../finding.js';
import { nielsen, wcag, wcagFromAxeTags } from '../standards.js';

const AXE_ADVICE: Record<string, string> = {
  'color-contrast':
    'Raise the contrast between text and its background to at least 4.5:1 (3:1 for large text: 24 px, or 18.66 px bold). Prefer adjusting the design token rather than one-off overrides.',
  'image-alt':
    'Give informative images a concise alt text that conveys their purpose; give decorative images alt="".',
  label: 'Associate a visible <label> with every form control (for/id or wrapping), not only a placeholder.',
  'button-name': 'Give every button an accessible name: visible text, or aria-label for icon-only buttons.',
  'link-name': 'Give every link discernible text: visible text, or aria-label for icon-only links.',
  'html-has-lang': 'Add a lang attribute to <html> that matches the page language (e.g. lang="en").',
  'html-lang-valid': 'Use a valid BCP 47 language tag in <html lang>.',
  'document-title': 'Give every page a unique, descriptive <title>.',
  'meta-viewport': 'Remove maximum-scale / user-scalable=no from the viewport meta tag so people can zoom.',
  region:
    'Place all content inside landmarks (header, nav, main, footer) so screen-reader users can navigate.',
  'landmark-one-main': 'Wrap the primary content of each page in a single <main> element.',
  'page-has-heading-one': 'Give each page one <h1> that names its main topic.',
  'heading-order': 'Do not skip heading levels; nest headings in order (h1 → h2 → h3).',
  'target-size':
    'Make pointer targets at least 24×24 CSS px, or space them so a 24 px circle around each does not overlap others.',
  'autocomplete-valid': 'Use valid autocomplete tokens (e.g. email, given-name, new-password).',
  'select-name': 'Associate a <label> with every <select>.',
  'nested-interactive': 'Do not put interactive controls inside other interactive controls.',
  'scrollable-region-focusable': 'Make scrollable regions keyboard-focusable (tabindex="0") and named.',
  'aria-allowed-attr': "Only use ARIA attributes allowed for the element's role.",
  'aria-required-children': 'Include the child roles the parent role requires (e.g. listitems inside list).',
  'duplicate-id-aria': 'Make ids referenced by ARIA attributes unique.',
  'link-in-text-block':
    'Distinguish links inside text by more than color (underline), or give them 3:1 contrast with surrounding text plus a non-color cue on focus/hover.',
  list: 'Only put <li>, <script> or <template> directly inside <ul>/<ol>.',
  'frame-title': 'Give every <iframe> a title describing its content.',
  'input-button-name': 'Give input buttons a value or aria-label.',
};

const SEVERITY: Record<string, Severity> = {
  critical: 'critical',
  serious: 'serious',
  moderate: 'moderate',
  minor: 'minor',
};

export function axeFindings(obs: PageObservation): Finding[] {
  if (!obs.axe) return [];
  const out: Finding[] = [];
  const vp = obs.viewport.name;
  for (const issue of obs.axe.violations) {
    const standards = wcagFromAxeTags(issue.tags);
    const bestPracticeOnly = standards.length === 0;
    if (bestPracticeOnly) {
      standards.push({
        standard: 'axe-core best practice',
        id: issue.id,
        title: issue.help,
        url: issue.helpUrl,
      });
    } else {
      standards.push({ standard: 'axe-core rule', id: issue.id, title: issue.help, url: issue.helpUrl });
    }
    let severity = SEVERITY[issue.impact ?? ''] ?? 'moderate';
    if (bestPracticeOnly && (severity === 'critical' || severity === 'serious')) severity = 'moderate';
    const evidence: Evidence[] = issue.nodes.map((n) => ({
      type: 'element',
      selector: n.target,
      snippet: n.html,
      ...(n.rect ? { rect: n.rect } : {}),
      ...(obs.screenshot ? { file: obs.screenshot } : {}),
      ...(n.data ? { data: pickData(n.data) } : {}),
      note: firstLine(n.summary),
    }));
    out.push(
      makeFinding({
        ruleId: `axe/${issue.id}`,
        title: issue.help,
        category: 'accessibility',
        kind: 'defect',
        severity,
        confidence: 'high',
        provenance: 'measured',
        url: obs.url,
        viewport: vp,
        description: issue.description,
        impact: bestPracticeOnly
          ? 'Not a WCAG failure on its own, but makes the page harder to use with assistive technology.'
          : `Fails WCAG ${standards
              .filter((s) => s.standard.startsWith('WCAG'))
              .map((s) => s.id)
              .join(', ')}: people using assistive technology, keyboards or low vision may be blocked.`,
        recommendation: AXE_ADVICE[issue.id] ?? `${issue.help}. See ${issue.helpUrl}`,
        standards,
        evidence,
        occurrences: issue.nodes.length,
        reproduction: [
          `Open ${obs.url} at the ${vp} viewport.`,
          `Run axe-core ${obs.axe.version} (rule "${issue.id}") or inspect: ${issue.nodes
            .slice(0, 3)
            .map((n) => `\`${n.target}\``)
            .join(', ')}.`,
        ],
      }),
    );
  }
  const ignored = obs.axe.ignoredLabels ?? [];
  if (ignored.length) {
    out.push(
      makeFinding({
        ruleId: 'jourilo/label-ignored',
        title: 'A label that screen readers do not read',
        category: 'accessibility',
        kind: 'defect',
        severity: 'minor',
        confidence: 'medium',
        provenance: 'measured',
        url: obs.url,
        viewport: vp,
        description: `${ignored.length} element(s) without a role, such as a <span>, carry an aria-label that says more than their text. ARIA does not allow a name there, so most screen readers read the text only.`,
        impact: 'What the label explains does not reach the people it was written for.',
        recommendation:
          'Put the words into the element as visually hidden text, or give the element a role that takes a name (e.g. role="img").',
        standards: [
          {
            standard: 'WAI-ARIA 1.2',
            id: 'namefromprohibited',
            title: 'Roles which cannot be named',
            url: 'https://www.w3.org/TR/wai-aria-1.2/#namefromprohibited',
          },
        ],
        evidence: ignored.slice(0, 10).map((n) => ({
          type: 'element' as const,
          selector: n.target,
          snippet: n.html,
          ...(n.rect ? { rect: n.rect } : {}),
          ...(obs.screenshot ? { file: obs.screenshot } : {}),
        })),
        occurrences: ignored.length,
        reproduction: [
          `Open ${obs.url} at the ${vp} viewport.`,
          `Read \`${ignored[0]!.target}\` with a screen reader and compare it with its aria-label.`,
        ],
      }),
    );
  }
  for (const issue of obs.axe.incomplete) {
    // Only surface manual-review items that relate to WCAG; best-practice "incomplete" items are noise.
    const standards = wcagFromAxeTags(issue.tags);
    if (!standards.length) continue;
    let nodes = issue.nodes;
    if (issue.id === 'color-contrast') {
      // Nodes whose rendered pixels were sampled (F8) are decided: the worst case fails, or every pixel passes.
      const failing = nodes.filter((n) => n.contrast && n.contrast.worst < contrastMinimum(n.contrast.large));
      if (failing.length) out.push(contrastOverImage(obs, failing));
      nodes = nodes.filter((n) => !n.contrast);
      if (!nodes.length) continue;
    }
    out.push(
      makeFinding({
        ruleId: `axe-review/${issue.id}`,
        title: `Needs manual review: ${issue.help}`,
        category: 'accessibility',
        kind: 'needs-review',
        severity: 'minor',
        confidence: 'low',
        provenance: 'measured',
        url: obs.url,
        viewport: vp,
        description: `axe-core could not decide this automatically (${issue.description}). A person must check it.`,
        impact: 'Unknown until reviewed.',
        recommendation: `Check each listed element by hand. ${issue.helpUrl}`,
        standards: [
          ...standards,
          { standard: 'axe-core rule', id: issue.id, title: issue.help, url: issue.helpUrl },
        ],
        evidence: nodes.slice(0, 8).map((n) => ({
          type: 'element',
          selector: n.target,
          snippet: n.html,
          ...(n.rect ? { rect: n.rect } : {}),
          ...(obs.screenshot ? { file: obs.screenshot } : {}),
          note: firstLine(n.summary),
        })),
        occurrences: nodes.length,
      }),
    );
  }
  return out;
}

/** WCAG 1.4.3 minimum: 4.5:1, or 3:1 for large text. */
const contrastMinimum = (large: boolean) => (large ? 3 : 4.5);

const ratio2 = (r: number) => Math.round(r * 100) / 100;

function contrastOverImage(obs: PageObservation, nodes: AxeNode[]): Finding {
  const vp = obs.viewport.name;
  return makeFinding({
    ruleId: 'jourilo/contrast-over-image',
    title: 'Text over an image or gradient has too little contrast',
    category: 'accessibility',
    kind: 'defect',
    severity: 'serious',
    confidence: 'medium',
    provenance: 'measured',
    url: obs.url,
    viewport: vp,
    description: `${nodes.length} text element(s) sit on a background image, gradient or overlapping element that axe-core could not reduce to one color. Sampling the rendered pixels behind the text shows that, where the background is closest to the text color, the contrast is below the WCAG minimum.`,
    impact:
      'People with low vision, and anyone reading on a phone in bright light, cannot read the parts of the text that sit on the matching part of the image.',
    recommendation:
      'Put a scrim behind the text (a solid or semi-transparent layer between image and text), move the text to a calmer part of the image, or change the text color, so every part of the background gives at least 4.5:1 (3:1 for large text: 24 px, or 18.66 px bold).',
    standards: [wcag('1.4.3')],
    evidence: nodes.slice(0, 8).map((n) => {
      const c = n.contrast!;
      const required = contrastMinimum(c.large);
      return {
        type: 'element' as const,
        selector: n.target,
        snippet: n.html,
        ...(n.rect ? { rect: n.rect } : {}),
        ...(obs.screenshot ? { file: obs.screenshot } : {}),
        data: { worstRatio: ratio2(c.worst), bestRatio: ratio2(c.best), required, large: c.large },
        note: `Sampled contrast ${ratio2(c.worst)}:1 at worst (${ratio2(c.best)}:1 at best); ${required}:1 is required.`,
      };
    }),
    occurrences: nodes.length,
    reproduction: [
      `Open ${obs.url} at the ${vp} viewport.`,
      `Compare the text color of ${nodes
        .slice(0, 3)
        .map((n) => `\`${n.target}\``)
        .join(', ')} with the part of the background image closest to it.`,
    ],
  });
}

function firstLine(s: string): string {
  return s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 2)
    .join(' ');
}

function pickData(d: Record<string, unknown>): Record<string, unknown> {
  const keep = [
    'fgColor',
    'bgColor',
    'contrastRatio',
    'expectedContrastRatio',
    'fontSize',
    'fontWeight',
    'messageKey',
  ];
  const out: Record<string, unknown> = {};
  for (const k of keep) if (k in d) out[k] = d[k];
  return out;
}

// A tab stop as an axe-style excerpt: the opening tag (class, id, role, state attributes) followed by its name, so
// the report stays readable and source location can match state rules. Older walks only recorded the name.
const stopSnippet = (s: { markup?: string; name: string }) =>
  s.markup ? excerpt(`${s.markup}${s.name}`, 240) : s.name;

const LANGUAGE_NAMES = {
  en: 'English',
  tr: 'Turkish',
  de: 'German',
  es: 'Spanish',
  fr: 'French',
  it: 'Italian',
  pt: 'Portuguese',
  nl: 'Dutch',
} as const;

/** Text in another language than `lang` says: a whole page (3.1.1) or parts that were left behind (3.1.2). */
export function languageFindings(obs: PageObservation): Finding[] {
  const check = obs.probe?.languages;
  if (!check?.foreign.length) return [];
  const vp = obs.viewport.name;
  const shot = obs.screenshot ? { file: obs.screenshot } : {};
  const evidence = (items: ForeignText[]): Evidence[] =>
    items.slice(0, 10).map((f) => ({
      type: 'element' as const,
      selector: f.selector,
      rect: f.rect,
      snippet: excerpt(f.text, 160),
      data: { source: f.source, declared: f.lang ?? '', detected: f.language },
      note: `${LANGUAGE_NAMES[f.language]}${f.source === 'text' ? '' : `, in ${f.source}`}`,
      ...shot,
    }));
  const base = { category: 'accessibility', url: obs.url, viewport: vp, provenance: 'heuristic' } as const;

  const pageLang = obs.probe?.inventory.lang ?? '';
  const count = (language: string) => check.foreign.filter((f) => f.language === language).length;
  const main = check.foreign.map((f) => f.language).sort((a, b) => count(b) - count(a))[0]!;
  const ofPage = check.foreign.filter((f) => f.language === main && f.lang === pageLang);
  if (ofPage.length >= 5 && ofPage.length > check.decided * 0.6 && ofPage.some((f) => f.sure)) {
    return [
      makeFinding({
        ...base,
        ruleId: 'jourilo/page-language',
        title: 'The page says it is in another language than it is',
        kind: 'defect',
        severity: 'serious',
        confidence: 'high',
        description: `<html lang="${pageLang}">, but ${ofPage.length} of ${check.decided} texts whose language could be told are ${LANGUAGE_NAMES[main]}.`,
        impact:
          'Screen readers pronounce the whole page with the wrong voice, and browsers offer the wrong translation.',
        recommendation: `Set lang on <html> to the language of the page (lang="${main}").`,
        standards: [wcag('3.1.1')],
        evidence: evidence(ofPage),
        occurrences: 1,
        reproduction: [`Open ${obs.url} and compare <html lang> with the text of the page.`],
      }),
    ];
  }

  const out: Finding[] = [];
  for (const sure of [true, false]) {
    const items = check.foreign.filter((f) => f.sure === sure);
    if (!items.length) continue;
    out.push(
      makeFinding({
        ...base,
        ruleId: sure ? 'jourilo/text-language' : 'jourilo/text-language-review',
        title: sure
          ? 'Text in another language than the page'
          : 'Needs manual review: a short text looks like another language than the page',
        kind: sure ? 'defect' : 'needs-review',
        severity: sure ? 'moderate' : 'minor',
        confidence: sure ? 'medium' : 'low',
        description: `${items.length} text(s) are written in ${[...new Set(items.map((f) => LANGUAGE_NAMES[f.language]))].join(', ')} but carry lang="${items[0]!.lang ?? ''}" (told by function words and letters; names, quotes and code are left out).`,
        impact:
          'Visitors meet a sentence they may not understand, and screen readers read it with the wrong pronunciation.',
        recommendation:
          'Translate the text. If it is meant to be in another language, put that language on its element (e.g. <span lang="en">).',
        standards: [wcag('3.1.2')],
        evidence: evidence(items),
        occurrences: items.length,
        reproduction: [
          `Open ${obs.url} at the ${vp} viewport.`,
          `Find \`${items[0]!.selector}\` and read it.`,
        ],
      }),
    );
  }
  return out;
}

export function keyboardFindings(obs: PageObservation): Finding[] {
  const kb = obs.keyboard;
  if (!kb) return [];
  const out: Finding[] = [];
  const vp = obs.viewport.name;
  const shot = obs.screenshot ? { file: obs.screenshot } : {};

  // A stop without a box (a 0 x 0 element, a dev-server overlay) cannot show an indicator and is not page content.
  const boxed = kb.stops.filter((s) => !s.boxless);
  const invisible = boxed.filter((s) => s.indicatorChecked && s.indicatorChanges.length === 0);
  if (invisible.length) {
    out.push(
      makeFinding({
        ruleId: 'jourilo/focus-visible',
        title: 'Keyboard focus is not visible',
        category: 'accessibility',
        kind: 'defect',
        severity: 'serious',
        confidence: 'high',
        provenance: 'measured',
        url: obs.url,
        viewport: vp,
        description: `${invisible.length} of ${boxed.length} elements reached with Tab look exactly the same focused and unfocused (outline, box-shadow, border, background, color, underline and the parent's styles were compared).`,
        impact: 'Keyboard users cannot see where they are on the page, so they cannot operate it reliably.',
        recommendation:
          'Do not remove the focus outline without a replacement. Add a clearly visible :focus-visible style (e.g. a 2 px outline with 3:1 contrast) to the shared button/link/input components.',
        standards: [wcag('2.4.7')],
        evidence: invisible.slice(0, 10).map((s) => ({
          type: 'element' as const,
          selector: s.selector,
          rect: s.rect,
          snippet: stopSnippet(s),
          note: `Tab stop #${s.index + 1}`,
          ...shot,
        })),
        occurrences: invisible.length,
        reproduction: [
          `Open ${obs.url} at the ${vp} viewport.`,
          `Press Tab ${invisible[0]!.index + 1} time(s) from the top of the page.`,
          `Observe that \`${invisible[0]!.selector}\` has focus but shows no focus indicator.`,
        ],
      }),
    );
  }

  const obscured = kb.stops.filter((s) => s.obscured);
  if (obscured.length) {
    out.push(
      makeFinding({
        ruleId: 'jourilo/focus-obscured',
        title: 'Focused element is hidden behind other content',
        category: 'accessibility',
        kind: 'defect',
        severity: 'serious',
        confidence: 'high',
        provenance: 'measured',
        url: obs.url,
        viewport: vp,
        description: `${obscured.length} element(s) received keyboard focus while entirely covered by other content, for example \`${obscured[0]!.selector}\` covered by \`${obscured[0]!.coverSelector ?? 'another element'}\` (checked with elementFromPoint at five points).`,
        impact: 'Keyboard users lose track of focus behind headers, banners, panels or chat widgets.',
        recommendation:
          'Move or close the covering content when focus enters it, or use scroll-padding (top and bottom) equal to the height of sticky bars.',
        standards: [wcag('2.4.11')],
        evidence: obscured.slice(0, 10).map((s) => ({
          type: 'element' as const,
          selector: s.selector,
          rect: s.rect,
          snippet: stopSnippet(s),
          // What a fixer needs to size scroll-padding-top; none of it is page text.
          data: {
            ...(s.coverSelector ? { coverSelector: s.coverSelector } : {}),
            ...(s.coverBarSelector ? { coverBarSelector: s.coverBarSelector } : {}),
            ...(s.coverBarId ? { coverBarId: s.coverBarId } : {}),
            ...(s.coverBarClasses ? { coverBarClasses: s.coverBarClasses } : {}),
            ...(s.coverPosition ? { coverPosition: s.coverPosition } : {}),
            ...(s.coverTop !== undefined ? { coverTop: s.coverTop } : {}),
            ...(s.coverHeight !== undefined ? { coverHeight: s.coverHeight } : {}),
          },
          ...shot,
        })),
        occurrences: obscured.length,
      }),
    );
  }

  if (kb.trap) {
    // WCAG 2.1.2 accepts a trap whose way out is explained; whether the explained key works needs a person.
    const advised = !!kb.trap.advice && kb.trap.adviceWorks !== false;
    const broken = !!kb.trap.advice && kb.trap.adviceWorks === false;
    out.push(
      makeFinding({
        ruleId: 'jourilo/keyboard-trap',
        title: advised ? 'Keyboard focus is held; the page explains a way out' : 'Keyboard focus is trapped',
        category: 'accessibility',
        kind: advised ? 'needs-review' : 'defect',
        severity: advised ? 'moderate' : 'critical',
        confidence: 'medium',
        provenance: 'observed',
        url: obs.url,
        viewport: vp,
        description: `${
          kb.trap.held
            ? `Focus stayed among ${kb.trap.selectors.length} element(s) outside any modal dialog through ${kb.trap.held} presses of Tab, ${kb.trap.held} of Shift+Tab and ${kb.trap.held} of Tab after Escape; it never returned to the page or the browser.`
            : `Pressing Tab cycled between ${kb.trap.selectors.length} element(s) outside any modal dialog while the page has ${kb.focusableCount} focusable elements.`
        }${advised ? ` The page explains how to leave ("${kb.trap.advice}")${kb.trap.adviceWorks ? ', and that key let focus out' : ''}; check that the instruction is announced before focus is held.` : ''}${broken ? ` The page says "${kb.trap.advice}", but pressing it did not let focus out.` : ''}`,
        impact: 'Keyboard users cannot reach the rest of the page and may have to reload it.',
        recommendation:
          'Remove custom keydown handlers that intercept Tab outside dialogs; if this is a dialog, mark it aria-modal="true" and provide Escape to close.',
        standards: [wcag('2.1.2')],
        evidence: kb.trap.selectors.map((s) => ({ type: 'element' as const, selector: s })),
        occurrences: 1,
      }),
    );
  }
  return out;
}

export function measuredA11yFindings(obs: PageObservation): Finding[] {
  const p = obs.probe;
  if (!p) return [];
  const out: Finding[] = [];
  const vp = obs.viewport.name;
  const shot = obs.screenshot ? { file: obs.screenshot } : {};

  // axe's target-size rule (explicitly enabled) is preferred; this probe covers runs without axe.
  const small = p.undersized.filter((u) => !u.uaControl);
  if (small.length && !obs.axe) {
    out.push(
      makeFinding({
        ruleId: 'jourilo/target-size',
        title: 'Touch/pointer targets smaller than 24×24 px',
        category: 'accessibility',
        kind: 'defect',
        severity: 'serious',
        confidence: 'high',
        provenance: 'measured',
        url: obs.url,
        viewport: vp,
        description: `${small.length} target(s) are under 24×24 CSS px and too close to a neighbouring target.`,
        impact: 'People with tremors, large fingers or imprecise pointers hit the wrong control.',
        recommendation:
          'Increase the hit area to at least 24×24 px (44×44 px is better on touch) with padding, or add spacing.',
        standards: [wcag('2.5.8')],
        evidence: small.slice(0, 10).map((u) => ({
          type: 'element' as const,
          selector: u.selector,
          rect: u.rect,
          snippet: u.name,
          data: { width: u.width, height: u.height, near: u.near },
          ...shot,
        })),
        occurrences: small.length,
      }),
    );
  }

  if (p.clickable.length) {
    out.push(
      makeFinding({
        ruleId: 'jourilo/pointer-only-control',
        title: 'Clickable elements that keyboard users cannot reach',
        category: 'accessibility',
        kind: 'defect',
        severity: 'serious',
        confidence: 'medium',
        provenance: 'heuristic',
        url: obs.url,
        viewport: vp,
        description: `${p.clickable.length} non-interactive element(s) look clickable (pointer cursor or onclick) but are not buttons/links and have no tabindex or role.`,
        impact: 'Keyboard and screen-reader users cannot activate these controls.',
        recommendation: 'Use a <button> (or <a href> for navigation) instead of a clickable <div>/<span>.',
        standards: [wcag('2.1.1'), wcag('4.1.2')],
        evidence: p.clickable.slice(0, 10).map((c) => ({
          type: 'element' as const,
          selector: c.selector,
          rect: c.rect,
          snippet: `<${c.tag}> ${c.name}`,
          ...shot,
        })),
        occurrences: p.clickable.length,
      }),
    );
  }

  if (p.pasteBlocked?.length) {
    out.push(
      makeFinding({
        ruleId: 'jourilo/paste-blocked',
        title: 'Pasting into password or code fields is blocked',
        category: 'accessibility',
        kind: 'defect',
        severity: 'serious',
        confidence: 'high',
        provenance: 'measured',
        url: obs.url,
        viewport: vp,
        description: `${p.pasteBlocked.length} credential field(s) cancel paste events, so passwords cannot be pasted from a password manager.`,
        impact:
          'People who rely on password managers or cannot memorize and transcribe passwords (cognitive and motor disabilities) are locked out.',
        recommendation:
          'Remove the paste blocking (onpaste handlers / preventDefault on paste) from credential fields.',
        standards: [wcag('3.3.8')],
        evidence: p.pasteBlocked.map((f) => ({
          type: 'element' as const,
          selector: f.selector,
          rect: f.rect,
          snippet: `<input type="${f.type}">`,
          ...shot,
        })),
        occurrences: p.pasteBlocked.length,
      }),
    );
  }

  // Input purpose (1.3.5) and placeholder-as-label checks over discovered forms.
  const PURPOSE =
    /email|e-mail|name|phone|tel|mobile|address|street|city|zip|postal|country|username|user|birthday|organization|company/i;
  for (const form of p.inventory.forms) {
    const missing = form.fields.filter(
      (f) =>
        (f.type === 'email' ||
          f.type === 'tel' ||
          f.type === 'password' ||
          PURPOSE.test(`${f.name ?? ''} ${f.label ?? ''}`)) &&
        !f.autocomplete &&
        f.type !== 'search' &&
        f.type !== 'checkbox' &&
        f.type !== 'radio',
    );
    if (missing.length && form.purpose !== 'search') {
      out.push(
        makeFinding({
          ruleId: 'jourilo/input-purpose',
          key: form.selector,
          title: 'Personal-data fields without autocomplete',
          category: 'accessibility',
          kind: 'defect',
          severity: 'moderate',
          confidence: 'medium',
          provenance: 'heuristic',
          url: obs.url,
          viewport: vp,
          description: `${missing.length} field(s) in the ${form.purpose} form collect information about the user but have no autocomplete attribute.`,
          impact:
            'Browsers and password managers cannot fill them; people with motor or cognitive disabilities type more.',
          recommendation: `Add autocomplete tokens, e.g. ${missing
            .slice(0, 4)
            .map((f) => `${f.name ?? f.type} → ${suggestAutocomplete(f.type, f.name, f.label, form.purpose)}`)
            .join(', ')}.`,
          standards: [wcag('1.3.5')],
          evidence: missing.map((f) => ({
            type: 'element' as const,
            selector: f.selector,
            snippet: `${f.type} name=${f.name ?? '∅'} label=${f.label ?? '∅'}`,
          })),
          occurrences: missing.length,
        }),
      );
    }
    const unlabeled = form.fields.filter((f) => !f.label && f.type !== 'hidden');
    if (unlabeled.length && !obs.axe?.violations.some((v) => v.id === 'label')) {
      out.push(
        makeFinding({
          ruleId: 'jourilo/placeholder-label',
          key: form.selector,
          title: 'Form fields rely on placeholder text instead of a label',
          category: 'usability',
          kind: 'defect',
          severity: 'moderate',
          confidence: 'high',
          provenance: 'measured',
          url: obs.url,
          viewport: vp,
          description: `${unlabeled.length} field(s) in the ${form.purpose} form have no <label>, aria-label or aria-labelledby; their only hint is placeholder text, which disappears while typing.`,
          impact:
            'People forget what a field asks for once they start typing; low-contrast placeholders are hard to read.',
          recommendation: 'Add a visible <label for> to each field; keep placeholders for examples only.',
          standards: [wcag('3.3.2')],
          evidence: unlabeled.map((f) => ({
            type: 'element' as const,
            selector: f.selector,
            snippet: `${f.type} name=${f.name ?? '∅'}`,
          })),
          occurrences: unlabeled.length,
        }),
      );
    }
  }
  return out;
}

export function suggestAutocomplete(
  type: string,
  name: string | null,
  label: string | null,
  purpose: string,
): string {
  // Field names and labels in en, tr, de, es, fr.
  const s = `${name ?? ''} ${label ?? ''}`.toLowerCase();
  if (type === 'password') return purpose === 'signup' ? 'new-password' : 'current-password';
  if (type === 'email' || /e-?mail|e-?posta|correo|courriel/.test(s)) return 'email';
  if (type === 'tel' || /phone|tel|mobile|cep|handy|móvil|portable/.test(s)) return 'tel';
  if (/first|given|vorname|prénom|^\s*ad\b|\bad\s*$|nombre(?! de usuario)/.test(s)) return 'given-name';
  if (/last|family|surname|soyad|nachname|apellido|\bnom de famille\b/.test(s)) return 'family-name';
  if (/user|kullanıcı adı|benutzername|usuario|identifiant/.test(s)) return 'username';
  if (/zip|postal|posta kodu|plz|postleitzahl|código postal|code postal/.test(s)) return 'postal-code';
  if (/city|town|şehir|\bil\b|stadt|\bort\b|ciudad|ville/.test(s)) return 'address-level2';
  if (/country|ülke|land|país|pays/.test(s)) return 'country-name';
  if (/street|address|adres|straße|strasse|dirección|adresse/.test(s)) return 'street-address';
  if (/company|organi[sz]ation|şirket|firma|unternehmen|empresa|entreprise|société/.test(s))
    return 'organization';
  if (/name|isim|\bad\b|nombre|\bnom\b/.test(s)) return 'name';
  return 'on (choose the matching token)';
}

const WIDGET_RULES: Record<
  NonNullable<PageObservation['widgets']>['issues'][number]['kind'],
  {
    ruleId: string;
    title: string;
    severity: Severity;
    impact: string;
    recommendation: string;
    standards: Finding['standards'];
  }
> = {
  'dialog-focus-not-moved': {
    ruleId: 'jourilo/dialog-focus',
    title: 'Opening a dialog does not move keyboard focus into it',
    severity: 'serious',
    impact: 'Keyboard and screen-reader users stay behind the dialog and may not know it opened.',
    recommendation:
      'When the dialog opens, move focus to its first focusable element (or the dialog itself with tabindex="-1"); use <dialog>.showModal() where possible.',
    standards: [
      wcag('2.4.3'),
      {
        standard: 'WAI-ARIA APG',
        id: 'dialog-modal',
        title: 'Dialog (Modal) Pattern',
        url: 'https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/',
      },
    ],
  },
  'composite-unreachable': {
    ruleId: 'jourilo/composite-keyboard',
    title: 'Items of a tab list, radio group, list box or menu bar cannot be reached with the keyboard',
    severity: 'serious',
    impact:
      'Keyboard and screen-reader users can reach only the current item; the other tabs, options or choices are out of reach.',
    recommendation:
      'Implement the arrow-key pattern for this widget (move focus or aria-activedescendant to the next item with the arrow keys), or put every item in the Tab order.',
    standards: [
      wcag('2.1.1'),
      {
        standard: 'WAI-ARIA APG',
        id: 'keyboard-interface',
        title: 'Developing a Keyboard Interface',
        url: 'https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/',
      },
    ],
  },
  'menu-arrows': {
    ruleId: 'jourilo/menu-arrow-keys',
    title: 'Arrow keys do not move between menu items',
    severity: 'serious',
    impact: 'Keyboard and screen-reader users cannot reach the menu items beyond the first one.',
    recommendation:
      'Move focus to the next or previous menu item with ArrowDown and ArrowUp (wrapping at the ends), as the APG menu button pattern describes.',
    standards: [
      wcag('2.1.1'),
      {
        standard: 'WAI-ARIA APG',
        id: 'menu-button',
        title: 'Menu Button Pattern',
        url: 'https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/',
      },
    ],
  },
  'menu-home-end': {
    ruleId: 'jourilo/menu-home-end',
    title: 'Home and End do not jump to the first and last menu item',
    severity: 'minor',
    impact: 'Keyboard users must press an arrow key many times to reach the ends of a long menu.',
    recommendation: 'Move focus to the first menu item on Home and to the last one on End.',
    standards: [
      wcag('2.1.1'),
      {
        standard: 'WAI-ARIA APG',
        id: 'menu-button',
        title: 'Menu Button Pattern',
        url: 'https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/',
      },
    ],
  },
  'menu-escape': {
    ruleId: 'jourilo/menu-escape',
    title: 'Escape does not close the menu',
    severity: 'moderate',
    impact: 'Keyboard users have no quick, expected way to dismiss an open menu.',
    recommendation: 'Close the menu on Escape and return focus to the menu button.',
    standards: [
      wcag('2.1.1'),
      {
        standard: 'WAI-ARIA APG',
        id: 'menu-button',
        title: 'Menu Button Pattern',
        url: 'https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/',
      },
    ],
  },
  'menu-focus-not-returned': {
    ruleId: 'jourilo/menu-focus-return',
    title: 'Focus is lost when the menu closes',
    severity: 'moderate',
    impact: 'After closing the menu, keyboard users are sent elsewhere and must find their place again.',
    recommendation: 'Move focus back to the menu button when the menu closes with Escape.',
    standards: [
      wcag('2.4.3'),
      {
        standard: 'WAI-ARIA APG',
        id: 'menu-button',
        title: 'Menu Button Pattern',
        url: 'https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/',
      },
    ],
  },
  'dialog-escape': {
    ruleId: 'jourilo/dialog-escape',
    title: 'Escape does not close the dialog',
    severity: 'moderate',
    impact: 'Keyboard users have no quick, expected way out of the dialog.',
    recommendation: 'Close the dialog on Escape (native <dialog> does this) and return focus to the trigger.',
    standards: [
      nielsen(3),
      {
        standard: 'WAI-ARIA APG',
        id: 'dialog-modal',
        title: 'Dialog (Modal) Pattern',
        url: 'https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/',
      },
    ],
  },
  'dialog-focus-not-returned': {
    ruleId: 'jourilo/dialog-focus-return',
    title: 'Focus is lost when the dialog closes',
    severity: 'moderate',
    impact:
      'After closing, keyboard users are sent elsewhere (often the top of the page) and must find their place again.',
    recommendation: 'Store the element that opened the dialog and focus it again when the dialog closes.',
    standards: [wcag('2.4.3')],
  },
  'dialog-focus-escapes': {
    ruleId: 'jourilo/dialog-focus-containment',
    title: 'Keyboard focus leaves an open dialog',
    severity: 'serious',
    impact: 'Keyboard users tab into the page hidden behind the overlay and lose track of where they are.',
    recommendation:
      'Keep focus inside a modal dialog while it is open (native <dialog>.showModal() or inert on the rest of the page).',
    standards: [
      wcag('2.4.3'),
      {
        standard: 'WAI-ARIA APG',
        id: 'dialog-modal',
        title: 'Dialog (Modal) Pattern',
        url: 'https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/',
      },
    ],
  },
  'dialog-no-role': {
    ruleId: 'jourilo/dialog-role',
    title: 'Overlay opens without a dialog role',
    severity: 'serious',
    impact: 'Screen-reader users are not told that a dialog opened, or what it is.',
    recommendation:
      'Use <dialog> (showModal) or role="dialog" with aria-modal="true" and an accessible name (aria-labelledby).',
    standards: [wcag('4.1.2')],
  },
  'expanded-state-mismatch': {
    ruleId: 'jourilo/expanded-state',
    title: 'aria-expanded does not match what is shown',
    severity: 'serious',
    impact: 'Screen readers announce the menu or section as collapsed when it is open (or the reverse).',
    recommendation:
      'Toggle aria-expanded on the trigger together with the visibility of the controlled element.',
    standards: [wcag('4.1.2')],
  },
};

export function widgetFindings(obs: PageObservation): Finding[] {
  const w = obs.widgets;
  if (!w?.issues.length) return [];
  const byKind = new Map<string, typeof w.issues>();
  for (const i of w.issues) byKind.set(i.kind, [...(byKind.get(i.kind) ?? []), i]);
  const shot = obs.screenshot ? { file: obs.screenshot } : {};
  return [...byKind].map(([kind, issues]) => {
    const r = WIDGET_RULES[kind as keyof typeof WIDGET_RULES];
    return makeFinding({
      ruleId: r.ruleId,
      title: r.title,
      category: 'accessibility',
      kind: 'defect',
      severity: r.severity,
      confidence: 'high',
      provenance: 'observed',
      url: obs.url,
      viewport: obs.viewport.name,
      description: issues.map((i) => `"${i.name}": ${i.detail}`).join(' '),
      impact: r.impact,
      recommendation: r.recommendation,
      standards: r.standards,
      evidence: issues.map((i) => ({
        type: 'element' as const,
        selector: i.trigger,
        rect: i.rect,
        snippet: i.name,
        note: i.detail,
        ...shot,
      })),
      occurrences: issues.length,
      reproduction: [
        `Open ${obs.url} at the ${obs.viewport.name} viewport.`,
        ...(issues[0]!.steps ?? [`Focus "${issues[0]!.name}" with Tab and press Enter.`, issues[0]!.detail]),
      ],
    });
  });
}

export function structureFindings(obs: PageObservation): Finding[] {
  const st = obs.probe?.structure;
  if (!st) return [];
  const out: Finding[] = [];
  const vp = obs.viewport.name;
  const shot = obs.screenshot ? { file: obs.screenshot } : {};
  const ev = (list: { selector: string; rect: Rect }[], snippet: (i: number) => string) =>
    list.slice(0, 10).map((x, i) => ({
      type: 'element' as const,
      selector: x.selector,
      rect: x.rect,
      snippet: snippet(i),
      ...shot,
    }));
  if (st.fieldsets.length)
    out.push(
      makeFinding({
        ruleId: 'jourilo/fieldset-legend',
        title: 'Fieldset without a legend',
        category: 'accessibility',
        kind: 'defect',
        severity: 'moderate',
        confidence: 'high',
        provenance: 'measured',
        url: obs.url,
        viewport: vp,
        description: `${st.fieldsets.length} fieldset(s) have no legend, aria-label or aria-labelledby (or an empty one), so the group of fields has no name.`,
        impact:
          'Screen-reader users hear the fields without the question they answer (e.g. "Yes / No" without "Do you have a passport?").',
        recommendation:
          'Give every fieldset a first-child <legend> with the group question (or an aria-label / aria-labelledby that names it); remove fieldsets used only for styling.',
        standards: [wcag('1.3.1'), wcag('3.3.2')],
        evidence: ev(st.fieldsets, (i) => st.fieldsets[i]!.issue),
        occurrences: st.fieldsets.length,
      }),
    );
  if (st.radioGroups.length)
    out.push(
      makeFinding({
        ruleId: 'jourilo/radio-group',
        title: 'Radio buttons are not grouped with a name',
        category: 'accessibility',
        kind: 'defect',
        severity: 'moderate',
        confidence: 'medium',
        provenance: 'measured',
        url: obs.url,
        viewport: vp,
        description: `${st.radioGroups.length} set(s) of radio buttons (${st.radioGroups.map((g) => `name="${g.name}" ×${g.count}`).join(', ')}) are not inside a fieldset with a legend or a named radiogroup.`,
        impact: 'The options are announced without the question they belong to.',
        recommendation:
          'Wrap each set in <fieldset> with a <legend> (or role="radiogroup" with aria-labelledby).',
        standards: [wcag('1.3.1')],
        evidence: ev(st.radioGroups, (i) => `name="${st.radioGroups[i]!.name}"`),
        occurrences: st.radioGroups.length,
      }),
    );
  if (st.tables.length)
    out.push(
      makeFinding({
        ruleId: 'jourilo/table-headers',
        title: 'Data table without header cells',
        category: 'accessibility',
        kind: 'defect',
        severity: 'moderate',
        confidence: 'medium',
        provenance: 'measured',
        url: obs.url,
        viewport: vp,
        description: `${st.tables.length} table(s) with at least 2×2 cells have no <th> (or header roles). If they hold data, their cells cannot be related to headers; if they are only for layout, mark them role="presentation".`,
        impact:
          'Screen-reader users hear a stream of values without knowing which row or column they belong to.',
        recommendation:
          'Use <th scope="col"> / <th scope="row"> for headers; use CSS instead of tables for layout.',
        standards: [wcag('1.3.1')],
        evidence: ev(st.tables, (i) => `${st.tables[i]!.rows}×${st.tables[i]!.cols} table`),
        occurrences: st.tables.length,
      }),
    );
  if (st.altTitle.length)
    out.push(
      makeFinding({
        ruleId: 'jourilo/empty-alt-with-title',
        title: 'Image marked decorative but described in its title',
        category: 'accessibility',
        kind: 'defect',
        severity: 'minor',
        confidence: 'medium',
        provenance: 'measured',
        url: obs.url,
        viewport: vp,
        description: `${st.altTitle.length} image(s) have alt="" (decorative) but a non-empty title, which suggests they carry meaning (e.g. "${st.altTitle[0]!.title}").`,
        impact: 'Screen readers skip the image, while sighted mouse users get the information as a tooltip.',
        recommendation:
          'If the image is informative, move the text into alt; if it is decorative, remove the title.',
        standards: [wcag('1.1.1')],
        evidence: ev(st.altTitle, (i) => `title="${st.altTitle[i]!.title}"`),
        occurrences: st.altTitle.length,
      }),
    );
  return out;
}
