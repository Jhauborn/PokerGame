import { describe, expect, it } from 'vitest';
import { HandCategory, parseCardCode } from '@pokergame/shared';
import {
  compareEvaluatedHands,
  describeHandHint,
  evaluateBestHand
} from '../evaluator.js';

function cards(codes: string[]) {
  return codes.map(parseCardCode);
}

describe('evaluator', () => {
  it('recognizes all 10 hand categories in strict descending order', () => {
    const hands = [
      {
        category: HandCategory.ROYAL_FLUSH,
        name: '皇家同花顺',
        cards: cards(['As', 'Ks', 'Qs', 'Js', 'Ts', '2c', '3d'])
      },
      {
        category: HandCategory.STRAIGHT_FLUSH,
        name: '同花顺',
        cards: cards(['9h', '8h', '7h', '6h', '5h', 'Ac', 'Kd'])
      },
      {
        category: HandCategory.FOUR_OF_A_KIND,
        name: '四条',
        cards: cards(['Ah', 'Ad', 'Ac', 'As', 'Kh', '2c', '3d'])
      },
      {
        category: HandCategory.FULL_HOUSE,
        name: '葫芦',
        cards: cards(['Kh', 'Kd', 'Kc', 'Qs', 'Qh', '2c', '3d'])
      },
      {
        category: HandCategory.FLUSH,
        name: '同花',
        cards: cards(['Ah', 'Jh', '9h', '5h', '2h', 'Kc', 'Qd'])
      },
      {
        category: HandCategory.STRAIGHT,
        name: '顺子',
        cards: cards(['9s', '8d', '7c', '6h', '5s', '2c', '2d'])
      },
      {
        category: HandCategory.THREE_OF_A_KIND,
        name: '三条',
        cards: cards(['Qh', 'Qd', 'Qc', 'As', '9h', '2c', '3d'])
      },
      {
        category: HandCategory.TWO_PAIR,
        name: '两对',
        cards: cards(['Ah', 'Ad', 'Kc', 'Ks', 'Qh', '2c', '3d'])
      },
      {
        category: HandCategory.ONE_PAIR,
        name: '一对',
        cards: cards(['Jh', 'Jd', 'Ac', 'Ks', '9h', '2c', '3d'])
      },
      {
        category: HandCategory.HIGH_CARD,
        name: '高牌',
        cards: cards(['Ah', 'Kd', 'Qc', '9s', '7h', '2c', '3d'])
      }
    ];

    const evaluated = hands.map((h) => {
      const res = evaluateBestHand(h.cards);
      expect(res.category).toBe(h.category);
      expect(res.categoryName).toBe(h.name);
      expect(res.bestFive).toHaveLength(5);
      return res;
    });

    for (let i = 0; i < evaluated.length - 1; i += 1) {
      expect(compareEvaluatedHands(evaluated[i], evaluated[i + 1])).toBeGreaterThan(0);
    }
  });

  it('handles A-2-3-4-5 wheel straight and wheel straight flush properly', () => {
    const wheel = evaluateBestHand(cards(['As', '2d', '3c', '4h', '5s', 'Kc', 'Qd']));
    const sixHigh = evaluateBestHand(cards(['2s', '3d', '4c', '5h', '6s', 'Kc', 'Qd']));
    expect(wheel.category).toBe(HandCategory.STRAIGHT);
    expect(wheel.tiebreakers).toEqual([5]);
    expect(compareEvaluatedHands(sixHigh, wheel)).toBeGreaterThan(0);

    const wheelSF = evaluateBestHand(cards(['As', '2s', '3s', '4s', '5s', 'Kd', 'Qd']));
    expect(wheelSF.category).toBe(HandCategory.STRAIGHT_FLUSH);
    expect(wheelSF.tiebreakers).toEqual([5]);
  });

  it('compares kickers accurately for same hand categories', () => {
    const pairAK = evaluateBestHand(cards(['As', 'Ad', 'Kc', '9h', '7s', '2c', '3d']));
    const pairAQ = evaluateBestHand(cards(['Ah', 'Ac', 'Qd', '9c', '7d', '2s', '3h']));
    expect(compareEvaluatedHands(pairAK, pairAQ)).toBeGreaterThan(0);

    const twoPairA = evaluateBestHand(cards(['Ks', 'Kd', 'Qs', 'Qd', 'Ah', '2c', '3c']));
    const twoPairJ = evaluateBestHand(cards(['Kh', 'Kc', 'Qh', 'Qc', 'Js', '2d', '3d']));
    expect(compareEvaluatedHands(twoPairA, twoPairJ)).toBeGreaterThan(0);

    const split1 = evaluateBestHand(cards(['As', 'Ks', 'Qs', 'Js', '9d', '2c', '3c']));
    const split2 = evaluateBestHand(cards(['Ah', 'Kh', 'Qh', 'Jh', '9c', '4d', '5d']));
    expect(compareEvaluatedHands(split1, split2)).toBe(0);
  });

  it('produces friendly Chinese hand hints preflop and postflop', () => {
    expect(describeHandHint(cards(['As', 'Ah']), [])).toBe('口袋对 A');
    expect(describeHandHint(cards(['As', 'Ks']), [])).toBe('高牌 AK同花');
    expect(
      describeHandHint(cards(['As', 'Ks']), cards(['Qs', 'Js', 'Ts']))
    ).toBe('皇家同花顺');
  });
});
