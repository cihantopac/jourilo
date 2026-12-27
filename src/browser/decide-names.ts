// Decides two axe-core results that are left for manual review although the page holds the answer: a control whose
// visible text axe cannot compare with its name (emoji and symbols), and an aria-label on an element that may not
// carry one. What stays unclear keeps its manual-review item.
import type { Page } from 'playwright-core';
import type { AxeIssue, AxeNode } from './capture.js';

const words = (s: string) =>
  s
    .normalize('NFC')
    .toLocaleLowerCase('en')
    .match(/[\p{L}\p{N}]+/gu) ?? [];

/** True when a person who says what they see says part of the name; symbols are not said (WCAG 2.5.3). */
export function nameHoldsText(visible: string, name: string): boolean {
  const seen = words(visible);
  return seen.length === 0 || ` ${words(name).join(' ')} `.includes(` ${seen.join(' ')} `);
}

/** What the ignored label would have added: nothing when the text already says it. */
export function labelAddsWords(visible: string, name: string): boolean {
  const seen = new Set(words(visible));
  return words(name).some((w) => !seen.has(w));
}

interface Names {
  visible: string;
  name: string;
}

const readNames = (targets: string[]): (Names | null)[] =>
  targets.map((target) => {
    if (target.includes('>>>')) return null;
    try {
      const el = document.querySelector<HTMLElement>(target);
      const name = el?.getAttribute('aria-label')?.trim();
      if (!el || !name) return null;
      return { visible: el.innerText ?? '', name };
    } catch {
      return null;
    }
  });

/** Settled items leave the manual-review list; labels that are certainly ignored are returned as nodes. */
export async function decideNames(page: Page, incomplete: AxeIssue[]): Promise<AxeNode[]> {
  const ignored: AxeNode[] = [];
  for (const issue of incomplete) {
    const mismatch = issue.id === 'label-content-name-mismatch';
    if (!mismatch && issue.id !== 'aria-prohibited-attr') continue;
    const names = (await page
      .evaluate(`(${String(readNames)})(${JSON.stringify(issue.nodes.map((n) => n.target))})`)
      .catch(() => [])) as (Names | null)[];
    issue.nodes = issue.nodes.filter((node, i) => {
      const n = names[i];
      if (!n) return true;
      if (mismatch) return !nameHoldsText(n.visible, n.name);
      if (labelAddsWords(n.visible, n.name)) ignored.push(node);
      return false;
    });
  }
  return ignored;
}
