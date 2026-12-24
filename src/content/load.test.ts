import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { content, validateContent } from './load';

describe('content', () => {
  it('validates versioned balance data and cross-file invariants', () => {
    expect(() => validateContent()).not.toThrow();
  });
  it('loads the same four tables in a strict UTF-8 JSON reader and the bundled game', () => {
    for (const [name, table] of Object.entries(content)) {
      const raw = readFileSync(new URL('../../data/' + name + '.json', import.meta.url), 'utf8');
      expect(JSON.parse(raw)).toEqual(table);
    }
  });
});
