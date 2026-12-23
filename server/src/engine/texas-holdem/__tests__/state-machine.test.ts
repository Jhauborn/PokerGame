import { describe, expect, it } from 'vitest';
import { parseCardCode } from '@pokergame/shared';
import {
  applyAction,
  createInitialTableState,
  getAllowedActions,
  getPotTotal,
  rebuyPlayer,
  removePlayer,
  revealHoleCards,
  seatPlayer,
  setPlayerSittingOut,
  startHand
} from '../state-machine.js';

function makeDeck(codes: string[]) {
  return codes.map(parseCardCode);
}

describe('texas-holdem state machine', () => {
  it('enforces 2-player Heads-up blind & action order (BTN=SB preflop first, BB postflop first)', () => {
    let state = createInitialTableState({
      startingChips: 1000,
      smallBlind: 10,
      bigBlind: 20
    });
    state = seatPlayer(state, { id: 'p1', nickname: 'Alice', seatIndex: 0 });
    state = seatPlayer(state, { id: 'p2', nickname: 'Bob', seatIndex: 1 });

    state = startHand(state);
    expect(state.phase).toBe('preflop');
    expect(state.dealerSeatIndex).toBe(0);
    expect(state.smallBlindSeatIndex).toBe(0);
    expect(state.bigBlindSeatIndex).toBe(1);
    // Heads-up preflop: BTN/SB (p1) acts first
    expect(state.actingPlayerId).toBe('p1');

    // p1 calls 10 -> BB (p2) gets preflop option
    state = applyAction(state, 'p1', { type: 'call' });
    expect(state.phase).toBe('preflop');
    expect(state.actingPlayerId).toBe('p2');
    expect(getAllowedActions(state, 'p2')?.canCheck).toBe(true);

    // p2 checks -> advances to flop, BB (p2) acts first post-flop!
    state = applyAction(state, 'p2', { type: 'check' });
    expect(state.phase).toBe('flop');
    expect(state.communityCards).toHaveLength(3);
    expect(state.actingPlayerId).toBe('p2');

    // Hand 2 rotates dealer button to seat 1
    state = applyAction(state, 'p2', { type: 'fold' });
    expect(state.phase).toBe('showdown');
    expect(state.showdown?.byFold).toBe(true);
    expect(state.showdown?.revealedHands).toHaveLength(0);
    expect(state.showdown?.totalWonByPlayer['p1']).toBe(40);

    state = startHand(state);
    expect(state.dealerSeatIndex).toBe(1);
    expect(state.smallBlindSeatIndex).toBe(1);
    expect(state.bigBlindSeatIndex).toBe(0);
    expect(state.actingPlayerId).toBe('p2');
  });

  it('tracks minRaise escalation and short-stack all-in reopening rules accurately', () => {
    let state = createInitialTableState({
      startingChips: 1000,
      smallBlind: 10,
      bigBlind: 20
    });
    // Seat 0: BTN (A), Seat 1: SB (B), Seat 2: BB (C, short stack 75)
    state = seatPlayer(state, { id: 'A', nickname: 'A', seatIndex: 0, chips: 1000 });
    state = seatPlayer(state, { id: 'B', nickname: 'B', seatIndex: 1, chips: 1000 });
    state = seatPlayer(state, { id: 'C', nickname: 'C', seatIndex: 2, chips: 75 });

    state = startHand(state);
    // 3-handed: Seat 0 = BTN, Seat 1 = SB, Seat 2 = BB -> UTG is Seat 0 (A)
    expect(state.actingPlayerId).toBe('A');
    expect(getAllowedActions(state, 'A')?.minRaiseTo).toBe(40);

    // A raises to 60 (increment 40) -> minRaiseIncrement becomes 40, next minRaiseTo = 100
    state = applyAction(state, 'A', { type: 'raise', amount: 60 });
    expect(state.actingPlayerId).toBe('B');
    expect(getAllowedActions(state, 'B')?.minRaiseTo).toBe(100);

    // B calls 60
    state = applyAction(state, 'B', { type: 'call' });
    expect(state.actingPlayerId).toBe('C');

    // C goes All-in for 75 (increment 15 < minRaiseIncrement 40 -> SHORT ALL-IN!)
    state = applyAction(state, 'C', { type: 'allin' });
    expect(state.currentBet).toBe(75);
    expect(state.actingPlayerId).toBe('A');

    // A ALREADY acted at this raise epoch -> A's raising right MUST NOT be reopened!
    const allowedA = getAllowedActions(state, 'A');
    expect(allowedA?.canCall).toBe(true);
    expect(allowedA?.callAmount).toBe(15);
    expect(allowedA?.canRaise).toBe(false);
    expect(allowedA?.canAllIn).toBe(false);
    expect(() => applyAction(state, 'A', { type: 'raise', amount: 115 })).toThrow();

    // A calls 15 -> B also cannot re-raise
    state = applyAction(state, 'A', { type: 'call' });
    const allowedB = getAllowedActions(state, 'B');
    expect(allowedB?.canCall).toBe(true);
    expect(allowedB?.canRaise).toBe(false);

    // B calls 15 -> advances to flop
    state = applyAction(state, 'B', { type: 'call' });
    expect(state.phase).toBe('flop');
    expect(getPotTotal(state)).toBe(225);
  });

  it('auto-deals remaining streets and splits side pots when everyone is all-in', () => {
    let state = createInitialTableState({
      startingChips: 1000,
      smallBlind: 10,
      bigBlind: 20
    });
    state = seatPlayer(state, { id: 'p1', nickname: 'Short', seatIndex: 0, chips: 100 });
    state = seatPlayer(state, { id: 'p2', nickname: 'Mid', seatIndex: 1, chips: 300 });
    state = seatPlayer(state, { id: 'p3', nickname: 'Deep', seatIndex: 2, chips: 500 });

    // Deal order starts from SB (p2): round 1 -> p2, p3, p1; round 2 -> p2, p3, p1
    // p2 (Mid): Ah Kh (Flush)
    // p3 (Deep): Qs Qd (Pair of Queens)
    // p1 (Short): As Ad (Trips Aces)
    // Board: Ac 9h 4h 2h 7c
    const deck = makeDeck([
      'Ah',
      'Qs',
      'As',
      'Kh',
      'Qd',
      'Ad',
      // Flop
      'Ac',
      '9h',
      '4h',
      // Turn
      '2h',
      // River
      '7c'
    ]);

    state = startHand(state, { customDeck: deck });
    // UTG is p1 (seat 0)
    state = applyAction(state, 'p1', { type: 'allin' }); // 100
    state = applyAction(state, 'p2', { type: 'allin' }); // 300
    state = applyAction(state, 'p3', { type: 'call' }); // calls 300

    // No more active players to bet against -> automatically runs out to showdown!
    expect(state.phase).toBe('showdown');
    expect(state.communityCards).toHaveLength(5);

    // Main pot: 300 (p1, p2, p3) -> p2 wins with Ace-high Flush!
    // Side pot: 400 (p2, p3) -> p2 wins with Ace-high Flush!
    expect(state.showdown?.totalWonByPlayer['p2']).toBe(700);
    const totalChips = state.players.reduce((s, p) => s + p.chips, 0);
    expect(totalChips).toBe(900); // 100 + 300 + 500 strictly conserved!

    // p1 is busted and can rebuy
    const p1 = state.players.find((p) => p.id === 'p1');
    expect(p1?.status).toBe('busted');
    state = rebuyPlayer(state, 'p1', 1000);
    expect(state.players.find((p) => p.id === 'p1')?.chips).toBe(1000);
    expect(state.players.find((p) => p.id === 'p1')?.status).toBe('waiting');
  });

  it('preserves dead pot chips when a player leaves mid-hand', () => {
    let state = createInitialTableState({
      startingChips: 1000,
      smallBlind: 10,
      bigBlind: 20
    });
    state = seatPlayer(state, { id: 'p1', nickname: 'A', seatIndex: 0, chips: 1000 });
    state = seatPlayer(state, { id: 'p2', nickname: 'B', seatIndex: 1, chips: 1000 });
    state = seatPlayer(state, { id: 'p3', nickname: 'C', seatIndex: 2, chips: 1000 });

    state = startHand(state);
    // p1 raises to 100, then leaves!
    state = applyAction(state, 'p1', { type: 'raise', amount: 100 });
    state = removePlayer(state, 'p1');

    expect(state.players.map((p) => p.id)).toEqual(['p2', 'p3']);
    // Total pot still holds p1's 100 + SB 10 + BB 20 = 130
    expect(getPotTotal(state)).toBe(130);

    // p2 folds -> p3 wins entire 130
    state = applyAction(state, 'p2', { type: 'fold' });
    expect(state.phase).toBe('showdown');
    expect(state.showdown?.totalWonByPlayer['p3']).toBe(130);
    expect(state.players.find((p) => p.id === 'p3')?.chips).toBe(1110);
  });

  it('skips sitting-out players on next hand and supports voluntary 1-card or 2-card reveal at showdown', () => {
    let state = createInitialTableState({
      startingChips: 1000,
      smallBlind: 10,
      bigBlind: 20
    });
    state = seatPlayer(state, { id: 'p1', nickname: 'A', seatIndex: 0 });
    state = seatPlayer(state, { id: 'p2', nickname: 'B', seatIndex: 1 });
    state = seatPlayer(state, { id: 'p3', nickname: 'C', seatIndex: 2 });

    // p3 sits out before hand starts
    state = setPlayerSittingOut(state, 'p3', true);
    state = startHand(state);

    const p3 = state.players.find((p) => p.id === 'p3')!;
    expect(p3.status).toBe('waiting');
    expect(p3.holeCards).toHaveLength(0);
    // Heads-up between p1 and p2
    expect(state.actingPlayerId).toBe('p1');

    // Cannot reveal before showdown
    expect(() => revealHoleCards(state, 'p2', [0])).toThrow();

    // p1 folds -> p2 wins by fold and voluntarily shows card 0, then card 1
    state = applyAction(state, 'p1', { type: 'fold' });
    expect(state.phase).toBe('showdown');
    state = revealHoleCards(state, 'p2', [0]);
    expect(state.voluntarilyRevealed['p2']).toEqual([0]);
    state = revealHoleCards(state, 'p2', [1]);
    expect(state.voluntarilyRevealed['p2']).toEqual([0, 1]);

    // p3 returns for hand 2 and gets dealt cards
    state = setPlayerSittingOut(state, 'p3', false);
    state = startHand(state);
    expect(state.players.find((p) => p.id === 'p3')?.holeCards).toHaveLength(2);
    expect(state.voluntarilyRevealed).toEqual({});
  });
});
