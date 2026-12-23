import { randomInt } from 'node:crypto';
import { RANKS, SUITS, type Card } from '@pokergame/shared';

export type RandomIntFn = (maxExclusive: number) => number;

const cryptoRandomInt: RandomIntFn = (maxExclusive: number) => randomInt(0, maxExclusive);

export function createStandardDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  return deck;
}

/**
 * Fisher-Yates shuffle using Node.js crypto.randomInt by default.
 * Never uses Math.random().
 */
export function shuffleCards(
  cards: readonly Card[],
  randomFn: RandomIntFn = cryptoRandomInt
): Card[] {
  const result = cards.map((card) => ({ ...card }));
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = randomFn(i + 1);
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

export function createShuffledDeck(randomFn: RandomIntFn = cryptoRandomInt): Card[] {
  return shuffleCards(createStandardDeck(), randomFn);
}
