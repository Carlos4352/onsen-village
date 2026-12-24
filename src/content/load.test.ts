import { describe, expect, it } from 'vitest';
import { validateContent } from './load';

describe('content', () => {
  it('validates versioned balance data and cross-file invariants', () => {
    expect(() => validateContent()).not.toThrow();
  });
});
