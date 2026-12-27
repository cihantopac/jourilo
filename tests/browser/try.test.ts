// Pressing buttons and searching: what does nothing is found, what works, waits, changes data or moves by itself is not.
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { runAudit } from '../../src/audit/engine.js';
import { parseViewports } from '../../src/browser/viewports.js';
import { Workspace } from '../../src/core/workspace.js';

const root = join(import.meta.dirname, '../../fixtures/try-lab');
let changed = 0;
const server = createServer((req, res) => {
  const path = new URL(req.url ?? '/', 'http://x').pathname;
  if (req.method === 'POST') changed++;
  try {
    res.setHeader('content-type', 'text/html');
    res.end(readFileSync(join(root, path === '/' ? 'index.html' : `${path}.html`)));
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

const ws = new Workspace(join(import.meta.dirname, '..', '.tmp', 'try-ws'));
const audit = async (path: string) => {
  const { run } = await runAudit(ws, {
    target: `${base}${path}`,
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
    tryPages: true,
    mode: 'website',
  });
  return run.findings.filter((f) => /\/(control|search)-/.test(f.ruleId));
};

it('names the dead and the covered control, and leaves the others alone', async () => {
  const found = await audit('/');
  const of = (rule: string) => found.find((f) => f.ruleId === rule)?.evidence.map((e) => e.selector);
  expect(of('jourilo/control-does-nothing')).toEqual(['#dead', '#nowhere']);
  expect(of('jourilo/control-covered')).toEqual(['#under']);
  expect(found.map((f) => f.ruleId).sort()).toEqual([
    'jourilo/control-covered',
    'jourilo/control-does-nothing',
  ]);
  expect(changed).toBe(0);
}, 90_000);

it.each([
  ['/silent-search', ['jourilo/search-no-reaction']],
  ['/empty-search', ['jourilo/search-nothing-found']],
  ['/ticker', []],
])(
  'says what trying shows on %s',
  async (path, rules) => {
    expect((await audit(path)).map((f) => f.ruleId)).toEqual(rules);
  },
  60_000,
);
