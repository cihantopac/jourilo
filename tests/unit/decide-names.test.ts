import { describe, expect, it } from 'vitest';
import { labelAddsWords, nameHoldsText } from '../../src/browser/decide-names.js';

describe('names axe leaves for a person', () => {
  it('accepts a name that holds the visible words, in order, and ignores symbols', () => {
    expect(nameHoldsText('☀️', 'Light')).toBe(true);
    expect(nameHoldsText('☀️\nAçık', 'Açık')).toBe(true);
    expect(nameHoldsText('Search →', 'Search the shop')).toBe(true);
    expect(nameHoldsText('Download the apps', 'Desktop and mobile apps')).toBe(false);
    expect(nameHoldsText('art', 'Start')).toBe(false);
  });
  it('knows whether an ignored label would have said more', () => {
    expect(labelAddsWords('2+', '2 years and older')).toBe(true);
    expect(labelAddsWords('Indoor use', 'indoor use')).toBe(false);
  });
});
