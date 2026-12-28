// The visit that says yes to the cookie notice, against pages that measure rightly, too early, not at all.

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { runAudit } from '../../src/audit/engine.js';
import { parseViewports } from '../../src/browser/viewports.js';
import { Workspace } from '../../src/core/workspace.js';

const root = join(import.meta.dirname, '../../fixtures/consent-lab');
const reports: string[] = [];
const server = createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  if (path.endsWith('.php')) reports.push(path);
  try {
    const file = path.includes('.') ? path : `${path}.html`;
    res.setHeader('content-type', file.endsWith('.js') ? 'text/javascript' : 'text/html');
    res.end(readFileSync(join(root, file)));
  } catch {
    res.statusCode = 404;
    res.end('not here');
  }
});
let base = '';
beforeAll(async () => {
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

const ws = new Workspace(join(import.meta.dirname, '..', '.tmp', 'consent-ws'));
const audit = async (page: string) => {
  const { run } = await runAudit(ws, {
    target: `${base}/${page}`,
    viewports: parseViewports('desktop'),
    maxPages: 1,
    maxDepth: 0,
    browser: 'chromium',
    headed: false,
    respectRobots: true,
    allowPrivate: false,
    keyboard: false,
    throttle: false,
    timeoutMs: 15_000,
    mask: [],
    forms: false,
    consent: true,
    mode: 'website',
  });
  return {
    rules: run.findings.filter((f) => f.ruleId.includes('/tracking')).map((f) => f.ruleId),
    limitations: run.limitations.filter((l) => /notice/.test(l)),
  };
};

it.each([
  ['right', []],
  ['own', []],
  ['early', ['jourilo/tracking-before-consent']],
  ['silent', ['jourilo/tracking-silent']],
  ['broken', ['jourilo/tracking-failed']],
  ['nothing', ['jourilo/tracking-not-started']],
])(
  'says what measurement does on /%s',
  async (page, rules) => {
    expect((await audit(page)).rules).toEqual(rules);
  },
  60_000,
);

it('says that there was no notice to answer, and never reports a visit of its own', async () => {
  const before = reports.length;
  const seen = await audit('plain');
  expect(seen.rules).toEqual([]);
  expect(seen.limitations.join()).toMatch(/No cookie notice/);
  // The ordinary capture of the page is a visit like any other; the consent visit adds none.
  expect(reports.length - before).toBe(1);
}, 60_000);
