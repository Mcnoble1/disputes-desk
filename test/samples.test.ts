import { describe, expect, it } from 'vitest';
import { parseNotification } from '../src/core/intake';
import { HISTORY_COUNT, LIVE_COUNT, historySample, liveSample } from '../src/core/samples';

const NOW = new Date('2026-12-12T09:00:00.000Z');

describe('samples', () => {
  it('every live sample is a valid notification', () => {
    for (let i = 0; i < LIVE_COUNT; i += 1) expect(parseNotification(liveSample(i, NOW), NOW).ok).toBe(true);
  });

  it('every past case is valid and has a decision, with distinct ARNs', () => {
    const arns = new Set<string>();
    for (let i = 0; i < HISTORY_COUNT; i += 1) {
      const s = historySample(i, NOW);
      expect(s && parseNotification(s.body, NOW).ok).toBe(true);
      if (s) arns.add(s.body.arn);
    }
    expect(arns.size).toBe(HISTORY_COUNT);
    expect(historySample(HISTORY_COUNT, NOW)).toBeNull();
  });
});
