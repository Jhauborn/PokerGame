import {
  HAND_CATEGORY_NAMES,
  HandCategory,
  RANK_LABELS,
  type Card,
  type EvaluatedHand,
  type Rank
} from '@pokergame/shared';

const BASE = 15;
const POW4 = BASE * BASE * BASE * BASE;
const POW5 = POW4 * BASE;
const POW3 = BASE * BASE * BASE;
const POW2 = BASE * BASE;

function encodeScore(category: HandCategory, tiebreakers: readonly number[]): number {
  const t0 = tiebreakers[0] ?? 0;
  const t1 = tiebreakers[1] ?? 0;
  const t2 = tiebreakers[2] ?? 0;
  const t3 = tiebreakers[3] ?? 0;
  const t4 = tiebreakers[4] ?? 0;
  return category * POW5 + t0 * POW4 + t1 * POW3 + t2 * POW2 + t3 * BASE + t4;
}

function evaluateFiveCards(cards: readonly Card[]): EvaluatedHand {
  if (cards.length !== 5) {
    throw new Error(`evaluateFiveCards requires exactly 5 cards, got ${cards.length}`);
  }

  const sorted = [...cards].sort((a, b) => b.rank - a.rank);
  const isFlush = sorted.every((c) => c.suit === sorted[0].suit);

  const countMap = new Map<Rank, Card[]>();
  for (const card of sorted) {
    const group = countMap.get(card.rank);
    if (group) {
      group.push(card);
    } else {
      countMap.set(card.rank, [card]);
    }
  }

  const groups = [...countMap.entries()].sort((a, b) => {
    if (b[1].length !== a[1].length) {
      return b[1].length - a[1].length;
    }
    return b[0] - a[0];
  });

  // Check straight (all 5 ranks must be unique)
  let isStraight = false;
  let straightHigh = 0;
  let straightCards: Card[] = sorted;

  if (groups.length === 5) {
    const ranks = sorted.map((c) => c.rank);
    if (ranks[0] - ranks[4] === 4) {
      isStraight = true;
      straightHigh = ranks[0];
      straightCards = sorted;
    } else if (
      ranks[0] === 14 &&
      ranks[1] === 5 &&
      ranks[2] === 4 &&
      ranks[3] === 3 &&
      ranks[4] === 2
    ) {
      // Wheel straight: 5-4-3-2-A
      isStraight = true;
      straightHigh = 5;
      straightCards = [sorted[1], sorted[2], sorted[3], sorted[4], sorted[0]];
    }
  }

  let category: HandCategory;
  let tiebreakers: number[];
  let bestFive: Card[];

  if (isFlush && isStraight) {
    category =
      straightHigh === 14 ? HandCategory.ROYAL_FLUSH : HandCategory.STRAIGHT_FLUSH;
    tiebreakers = [straightHigh];
    bestFive = straightCards;
  } else if (groups[0][1].length === 4) {
    category = HandCategory.FOUR_OF_A_KIND;
    tiebreakers = [groups[0][0], groups[1][0]];
    bestFive = [...groups[0][1], ...groups[1][1]];
  } else if (groups[0][1].length === 3 && groups[1][1].length === 2) {
    category = HandCategory.FULL_HOUSE;
    tiebreakers = [groups[0][0], groups[1][0]];
    bestFive = [...groups[0][1], ...groups[1][1]];
  } else if (isFlush) {
    category = HandCategory.FLUSH;
    tiebreakers = sorted.map((c) => c.rank);
    bestFive = sorted;
  } else if (isStraight) {
    category = HandCategory.STRAIGHT;
    tiebreakers = [straightHigh];
    bestFive = straightCards;
  } else if (groups[0][1].length === 3) {
    category = HandCategory.THREE_OF_A_KIND;
    tiebreakers = [groups[0][0], groups[1][0], groups[2][0]];
    bestFive = [...groups[0][1], ...groups[1][1], ...groups[2][1]];
  } else if (groups[0][1].length === 2 && groups[1][1].length === 2) {
    category = HandCategory.TWO_PAIR;
    tiebreakers = [groups[0][0], groups[1][0], groups[2][0]];
    bestFive = [...groups[0][1], ...groups[1][1], ...groups[2][1]];
  } else if (groups[0][1].length === 2) {
    category = HandCategory.ONE_PAIR;
    tiebreakers = [groups[0][0], groups[1][0], groups[2][0], groups[3][0]];
    bestFive = [...groups[0][1], ...groups[1][1], ...groups[2][1], ...groups[3][1]];
  } else {
    category = HandCategory.HIGH_CARD;
    tiebreakers = sorted.map((c) => c.rank);
    bestFive = sorted;
  }

  return {
    category,
    categoryName: HAND_CATEGORY_NAMES[category],
    score: encodeScore(category, tiebreakers),
    bestFive,
    tiebreakers
  };
}

/**
 * Evaluates 5 to 7 (or more) cards and returns the highest-ranked 5-card Texas Hold'em hand.
 */
export function evaluateBestHand(cards: readonly Card[]): EvaluatedHand {
  if (cards.length < 5) {
    throw new Error(`evaluateBestHand requires at least 5 cards, got ${cards.length}`);
  }
  if (cards.length === 5) {
    return evaluateFiveCards(cards);
  }

  let best: EvaluatedHand | null = null;
  const n = cards.length;
  for (let a = 0; a < n - 4; a += 1) {
    for (let b = a + 1; b < n - 3; b += 1) {
      for (let c = b + 1; c < n - 2; c += 1) {
        for (let d = c + 1; d < n - 1; d += 1) {
          for (let e = d + 1; e < n; e += 1) {
            const candidate = evaluateFiveCards([
              cards[a],
              cards[b],
              cards[c],
              cards[d],
              cards[e]
            ]);
            if (!best || candidate.score > best.score) {
              best = candidate;
            }
          }
        }
      }
    }
  }

  if (!best) {
    throw new Error('Failed to evaluate best hand');
  }
  return best;
}

export function compareEvaluatedHands(a: EvaluatedHand, b: EvaluatedHand): number {
  return a.score - b.score;
}

/**
 * Generates a concise Chinese hint for a player's current hand strength
 * (supports preflop 2-card hands as well as 5~7 card post-flop hands).
 */
export function describeHandHint(
  holeCards: readonly Card[],
  communityCards: readonly Card[]
): string | null {
  if (holeCards.length === 0) {
    return null;
  }
  const all = [...holeCards, ...communityCards];
  if (all.length >= 5) {
    return evaluateBestHand(all).categoryName;
  }
  if (holeCards.length === 2) {
    const [c1, c2] = holeCards;
    if (c1.rank === c2.rank) {
      return `口袋对 ${RANK_LABELS[c1.rank]}`;
    }
    const high = c1.rank > c2.rank ? c1 : c2;
    const low = c1.rank > c2.rank ? c2 : c1;
    const suitedTag = c1.suit === c2.suit ? '同花' : '';
    return `高牌 ${RANK_LABELS[high.rank]}${RANK_LABELS[low.rank]}${suitedTag}`;
  }
  return null;
}
