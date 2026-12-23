export type Suit = 's' | 'h' | 'd' | 'c';

export const SUITS: readonly Suit[] = ['s', 'h', 'd', 'c'] as const;

export const SUIT_SYMBOLS: Readonly<Record<Suit, string>> = {
  s: '♠',
  h: '♥',
  d: '♦',
  c: '♣'
};

export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;

export const RANK_LABELS: Readonly<Record<Rank, string>> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A'
};

export const RANK_CODES: Readonly<Record<Rank, string>> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: 'T',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A'
};

export interface Card {
  suit: Suit;
  rank: Rank;
}

export enum HandCategory {
  HIGH_CARD = 0,
  ONE_PAIR = 1,
  TWO_PAIR = 2,
  THREE_OF_A_KIND = 3,
  STRAIGHT = 4,
  FLUSH = 5,
  FULL_HOUSE = 6,
  FOUR_OF_A_KIND = 7,
  STRAIGHT_FLUSH = 8,
  ROYAL_FLUSH = 9
}

export const HAND_CATEGORY_NAMES: Readonly<Record<HandCategory, string>> = {
  [HandCategory.HIGH_CARD]: '高牌',
  [HandCategory.ONE_PAIR]: '一对',
  [HandCategory.TWO_PAIR]: '两对',
  [HandCategory.THREE_OF_A_KIND]: '三条',
  [HandCategory.STRAIGHT]: '顺子',
  [HandCategory.FLUSH]: '同花',
  [HandCategory.FULL_HOUSE]: '葫芦',
  [HandCategory.FOUR_OF_A_KIND]: '四条',
  [HandCategory.STRAIGHT_FLUSH]: '同花顺',
  [HandCategory.ROYAL_FLUSH]: '皇家同花顺'
};

export interface EvaluatedHand {
  category: HandCategory;
  categoryName: string;
  /** Comparable integer score; larger is strictly stronger */
  score: number;
  /** The best 5 cards forming this hand */
  bestFive: Card[];
  /** Tiebreaker rank sequence (e.g. [5,4,3,2,1] for A-2-3-4-5 wheel straight) */
  tiebreakers: number[];
}

export function cardToCode(card: Card): string {
  return `${RANK_CODES[card.rank]}${card.suit}`;
}

export function cardEquals(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}

const CODE_TO_RANK: Readonly<Record<string, Rank>> = {
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  T: 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14
};

const VALID_SUITS = new Set<string>(SUITS);

export function parseCardCode(code: string): Card {
  const trimmed = code.trim();
  if (trimmed.length !== 2) {
    throw new Error(`Invalid card code: ${code}`);
  }
  const rankChar = trimmed[0].toUpperCase();
  const suitChar = trimmed[1].toLowerCase();
  const rank = CODE_TO_RANK[rankChar];
  if (!rank || !VALID_SUITS.has(suitChar)) {
    throw new Error(`Invalid card code: ${code}`);
  }
  return { rank, suit: suitChar as Suit };
}
