// End-to-end: real Chromium against fixture sites with seeded defects. This is the quality gate for detection:
// every seeded defect must be found, nothing may be reported on the clean control site, and root causes must
// point at the right files.
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import axe from 'axe-core';
import { describe, expect, it } from 'vitest';
import { benchFixture } from '../../src/cli/commands/bench.js';
import { Workspace } from '../../src/core/workspace.js';

const ws = join(import.meta.dirname, '..', '.tmp', 'browser-ws');

describe('fixture benchmark', () => {
  it('finds every seeded defect in acme-saas with correct root-cause files', async () => {
    const r = await benchFixture(join(import.meta.dirname, '../../fixtures/sites/acme-saas'), ws);
    expect(r.missed).toEqual([]);
    expect(r.falsePositives).toEqual([]);
    expect(r.sourceMisses).toEqual([]);
  });
  it('checks design consistency against a locked Markilo brand', async () => {
    const r = await benchFixture(join(import.meta.dirname, '../../fixtures/sites/brand-site'), ws);
    expect(r.missed).toEqual([]);
    expect(r.falsePositives).toEqual([]);
  });
  it('operates dialogs and disclosures with the keyboard without flagging correct ones', async () => {
    const r = await benchFixture(join(import.meta.dirname, '../../fixtures/sites/widgets-lab'), ws);
    expect(r.missed).toEqual([]);
    expect(r.falsePositives).toEqual([]);
    expect(r.excessDefects).toEqual([]);
    expect(r.sourceMisses).toEqual([]);
    // The keyboard walk records the element's markup, so its class and state reach source location.
    const { run } = new Workspace(ws).loadRun('latest');
    const focus = run.findings.find(
      (f) => f.ruleId === 'jourilo/focus-visible' && f.url.endsWith('/pressed-tools'),
    );
    expect(focus?.evidence[0]?.snippet).toBe('<button class="tool" aria-pressed="true">Saw');
    // About 20 pages with keyboard walks (menus, dialogs, disclosures): ~110 s on Linux CI, more on macOS runners.
  }, 300_000);
  it('finds text left in another language, and stays quiet about names and quotes', async () => {
    const r = await benchFixture(join(import.meta.dirname, '../../fixtures/sites/language-lab'), ws);
    expect(r.missed).toEqual([]);
    expect(r.falsePositives).toEqual([]);
  });
  it('applies conversion, form and field-purpose heuristics to a Turkish site', async () => {
    const r = await benchFixture(join(import.meta.dirname, '../../fixtures/sites/tr-dukkan'), ws);
    expect(r.missed).toEqual([]);
    expect(r.falsePositives).toEqual([]);
  });
  it('applies conversion and form heuristics to an Italian site', async () => {
    const r = await benchFixture(join(import.meta.dirname, '../../fixtures/sites/it-negozio'), ws);
    expect(r.missed).toEqual([]);
    expect(r.falsePositives).toEqual([]);
  });
  it('applies conversion and form heuristics to a Portuguese site', async () => {
    const r = await benchFixture(join(import.meta.dirname, '../../fixtures/sites/pt-loja'), ws);
    expect(r.missed).toEqual([]);
    expect(r.falsePositives).toEqual([]);
  });
  it('applies conversion and form heuristics to a Dutch site', async () => {
    const r = await benchFixture(join(import.meta.dirname, '../../fixtures/sites/nl-winkel'), ws);
    expect(r.missed).toEqual([]);
    expect(r.falsePositives).toEqual([]);
  });
  it('checks form grouping, data tables and image alternatives', async () => {
    const r = await benchFixture(join(import.meta.dirname, '../../fixtures/sites/structure-lab'), ws);
    expect(r.missed).toEqual([]);
    expect(r.falsePositives).toEqual([]);
    expect(r.excessDefects).toEqual([]);
  });
  it('decides contrast over images from the rendered pixels (F8)', async () => {
    const r = await benchFixture(join(import.meta.dirname, '../../fixtures/sites/contrast-lab'), ws);
    expect(r.missed).toEqual([]);
    expect(r.falsePositives).toEqual([]);
    expect(r.excessDefects).toEqual([]);
    const { run } = new Workspace(ws).loadRun('latest');
    const at = (path: string) =>
      run.findings.find((f) => f.ruleId === 'jourilo/contrast-over-image' && f.url.endsWith(path))
        ?.evidence[0]?.data as { worstRatio: number; bestRatio: number; required: number } | undefined;
    expect(at('/light')!.worstRatio).toBeLessThan(3);
    // Review Focus 1: the dark half passes, the light half does not; the worst case decides.
    expect(at('/mixed')!.worstRatio).toBeLessThan(3);
    expect(at('/mixed')!.bestRatio).toBeGreaterThanOrEqual(7);
  });
  it("runs axe under a strict CSP and never reports Jourilo's own injection as the site's error", async () => {
    const r = await benchFixture(join(import.meta.dirname, '../../fixtures/sites/csp-lab'), ws);
    expect(r.missed).toEqual([]);
    expect(r.falsePositives).toEqual([]);
    const { run } = new Workspace(ws).loadRun('latest');
    // axe ran on every page, the nonce-only ones included.
    expect(run.limitations.filter((l) => /axe/i.test(l))).toEqual([]);
    // The site's own CSP refusal (its inline e-mail decoder) is still evidence; a refusal of Jourilo's injected
    // axe (an inline script whose hash is the axe source's) never is.
    const axeHash = createHash('sha256').update(axe.source).digest('base64');
    const consoleTexts = run.findings
      .filter((f) => f.ruleId === 'jourilo/console-errors')
      .flatMap((f) => f.evidence.map((e) => e.snippet ?? ''));
    expect(consoleTexts.some((t) => /inline script/i.test(t))).toBe(true);
    expect(consoleTexts.filter((t) => t.includes(axeHash))).toEqual([]);
  });
  it('reports no defects at all (minor included) on the clean control site', async () => {
    const r = await benchFixture(join(import.meta.dirname, '../../fixtures/sites/clean-shop'), ws);
    expect(r.excessDefects).toEqual([]);
  });
});
