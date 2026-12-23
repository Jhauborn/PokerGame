import { describe, expect, it } from 'vitest';
import { parseCardCode, type EvaluatedHand } from '@pokergame/shared';
import { evaluateBestHand } from '../evaluator.js';
import { calculateSidePots, distributePots } from '../pots.js';

function evalCodes(codes: string[]): EvaluatedHand {
  return evaluateBestHand(codes.map(parseCardCode));
}

describe('pots', () => {
  it('calculates main pot and multiple side pots for 4-way all-in', () => {
    const pots = calculateSidePots([
      { id: 'p1', totalContribution: 100, folded: false },
      { id: 'p2', totalContribution: 300, folded: false },
      { id: 'p3', totalContribution: 500, folded: false },
      { id: 'p4', totalContribution: 500, folded: true }
    ]);

    // Slice 1 (0..100): 4*100 = 400 (eligible: p1, p2, p3)
    // Slice 2 (100..300): 3*200 = 600 (eligible: p2, p3)
    // Slice 3 (300..500): 2*200 = 400 (eligible: p3)
    expect(pots).toEqual([
      { amount: 400, eligiblePlayerIds: ['p1', 'p2', 'p3'] },
      { amount: 600, eligiblePlayerIds: ['p2', 'p3'] },
      { amount: 400, eligiblePlayerIds: ['p3'] }
    ]);

    const total = pots.reduce((s, p) => s + p.amount, 0);
    expect(total).toBe(1400);
  });

  it('awards each side pot only to eligible contenders', () => {
    const pots = calculateSidePots([
      { id: 'short', totalContribution: 100, folded: false },
      { id: 'mid', totalContribution: 250, folded: false },
      { id: 'deep', totalContribution: 250, folded: false }
    ]);

    const evaluations = new Map<string, EvaluatedHand>([
      // short has strongest hand (Full House), mid has Flush, deep has Two Pair
      ['short', evalCodes(['As', 'Ad', 'Ac', 'Ks', 'Kd'])],
      ['mid', evalCodes(['Ah', 'Jh', '9h', '5h', '2h'])],
      ['deep', evalCodes(['Qs', 'Qd', 'Jc', 'Jd', '9s'])]
    ]);

    const { totalWonByPlayer } = distributePots(pots, evaluations, [
      'short',
      'mid',
      'deep'
    ]);

    expect(totalWonByPlayer['short']).toBe(300);
    expect(totalWonByPlayer['mid']).toBe(300);
    expect(totalWonByPlayer['deep']).toBeUndefined();
  });

  it('splits tied pots and awards odd chips clockwise from left of dealer', () => {
    const pots = [{ amount: 101, eligiblePlayerIds: ['p1', 'p2', 'p3'] }];
    const tieHand = evalCodes(['As', 'Ks', 'Qs', 'Js', '9d']);
    const weakHand = evalCodes(['2c', '4d', '6h', '8s', 'Td']);

    const evaluations = new Map<string, EvaluatedHand>([
      ['p1', tieHand],
      ['p2', tieHand],
      ['p3', weakHand]
    ]);

    // p2 is immediately left of dealer, then p3, then p1
    const { totalWonByPlayer } = distributePots(pots, evaluations, ['p2', 'p3', 'p1']);
    expect(totalWonByPlayer['p2']).toBe(51);
    expect(totalWonByPlayer['p1']).toBe(50);
    expect(totalWonByPlayer['p3']).toBeUndefined();
  });
});
