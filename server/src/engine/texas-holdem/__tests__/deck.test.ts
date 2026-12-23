import { describe, expect, it } from 'vitest';
import { cardToCode } from '@pokergame/shared';
import { createShuffledDeck, createStandardDeck } from '../deck.js';

describe('deck', () => {
  it('creates a standard 52-card deck with all unique cards', () => {
    const deck = createStandardDeck();
    expect(deck).toHaveLength(52);
    const codes = new Set(deck.map(cardToCode));
    expect(codes.size).toBe(52);
  });

  it('shuffles all 52 cards without duplicates or omissions', () => {
    const shuffled = createShuffledDeck();
    expect(shuffled).toHaveLength(52);
    const codes = new Set(shuffled.map(cardToCode));
    expect(codes.size).toBe(52);
  });

  it('supports deterministic shuffling with an injected RNG', () => {
    const d1 = createShuffledDeck((max) => max - 1);
    const d2 = createShuffledDeck((max) => max - 1);
    expect(d1.map(cardToCode)).toEqual(d2.map(cardToCode));
  });
});
